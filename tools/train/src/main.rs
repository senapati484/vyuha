//! Trains Vyuha's NNUE (`(768x4hm -> H) x 2 -> 8` SCReLU with `l0f` factoriser; default `H = 256`,
//! configurable via `--hidden 384|512`) strictly from random weights using `jw1912/bullet`.
//!
//! Byte layout saved in `quantised.bin` (padded to 64-byte `"bullet"` alignment):
//! - `l0w`: `[i16; 4 * 768 * H]` (factoriser `l0f` merged in, quantised `QA = 255`)
//! - `l0b`: `[i16; H]`           (quantised `QA = 255`)
//! - `l1w`: `[i16; 8 * 2 * H]`   (transposed per output bucket, quantised `QB = 64`)
//! - `l1b`: `[i16; 8]`           (quantised `QA * QB`)

use bullet_lib::{
    game::{
        inputs::{get_num_buckets, ChessBucketsMirrored},
        outputs::MaterialCount,
    },
    nn::{
        optimiser::{AdamW, AdamWParams},
        InitSettings, Shape,
    },
    trainer::{
        save::SavedFormat,
        schedule::{lr, wdl, TrainingSchedule, TrainingSteps},
        settings::LocalSettings,
    },
    value::{loader, ValueTrainerBuilder},
};

const DEFAULT_HIDDEN_SIZE: usize = 256;
const NUM_OUTPUT_BUCKETS: usize = 8;
const SCALE: i32 = 400;
const QA: i16 = 255;
const QB: i16 = 64;

/// 4 horizontally mirrored king buckets (a..d files, mirrored with e..h):
/// - 0: castled wingside (a1, b1, a2, b2 / g1, h1, g2, h2)
/// - 1: central back rank (c1, d1, c2, d2 / e1, f1, e2, f2)
/// - 2: mid-board ranks (3-4)
/// - 3: advanced / endgame ranks (5-8)
#[rustfmt::skip]
const BUCKET_LAYOUT: [usize; 32] = [
    0, 0, 1, 1,
    0, 0, 1, 1,
    2, 2, 2, 2,
    2, 2, 2, 2,
    3, 3, 3, 3,
    3, 3, 3, 3,
    3, 3, 3, 3,
    3, 3, 3, 3,
];
const NUM_INPUT_BUCKETS: usize = get_num_buckets(&BUCKET_LAYOUT);

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mut data_paths: Vec<String> = Vec::new();
    let mut net_id = "vyuha-nnue-v2".to_string();
    let mut batch_size: usize = 16_384;
    let mut batches_per_superbatch: usize = 610;
    let mut end_superbatch: usize = 12;
    let mut initial_lr: f32 = 0.001;
    let mut wdl_value: f32 = 0.10;
    let mut save_rate: usize = 6;
    let mut queue_size: usize = 16;
    let mut hidden_size: usize = DEFAULT_HIDDEN_SIZE;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--data" => {
                if let Some(v) = args.get(i + 1) {
                    data_paths.push(v.clone());
                    i += 1;
                }
            }
            "--net-id" => {
                if let Some(v) = args.get(i + 1) {
                    net_id = v.clone();
                    i += 1;
                }
            }
            "--batch-size" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    batch_size = v;
                    i += 1;
                }
            }
            "--batches" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    batches_per_superbatch = v;
                    i += 1;
                }
            }
            "--superbatches" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    end_superbatch = v;
                    i += 1;
                }
            }
            "--lr" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    initial_lr = v;
                    i += 1;
                }
            }
            "--wdl" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    wdl_value = v;
                    i += 1;
                }
            }
            "--save-rate" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    save_rate = v;
                    i += 1;
                }
            }
            "--queue" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    queue_size = v;
                    i += 1;
                }
            }
            "--hidden" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) {
                    hidden_size = v;
                    i += 1;
                }
            }
            other if !other.starts_with('-') => data_paths.push(other.to_string()),
            other => {
                eprintln!("Unknown trainer flag: {other}");
                std::process::exit(1);
            }
        }
        i += 1;
    }

    if data_paths.is_empty() {
        data_paths.push("../datagen/data/gen2_5m.data".to_string());
    }
    let path_refs: Vec<&str> = data_paths.iter().map(|s| s.as_str()).collect();
    println!(
        "Training {net_id}: (768x{NUM_INPUT_BUCKETS}hm -> {hidden_size})x2 -> {NUM_OUTPUT_BUCKETS} | wdl={wdl_value} lr={initial_lr} sb={end_superbatch} | data={path_refs:?}"
    );

    let mut trainer = ValueTrainerBuilder::default()
        .dual_perspective()
        .optimiser(AdamW)
        .inputs(ChessBucketsMirrored::new(BUCKET_LAYOUT))
        .output_buckets(MaterialCount::<NUM_OUTPUT_BUCKETS>)
        .save_format(&[
            SavedFormat::id("l0w")
                .transform(|store, weights| {
                    let factoriser = store.get("l0f").values.f32().repeat(NUM_INPUT_BUCKETS);
                    weights.into_iter().zip(factoriser).map(|(a, b)| a + b).collect()
                })
                .round()
                .quantise::<i16>(QA),
            SavedFormat::id("l0b").round().quantise::<i16>(QA),
            // Transposed layout: bucket-major `[bucket * 2 * HIDDEN + idx]` for fast SIMD dot products.
            SavedFormat::id("l1w").round().quantise::<i16>(QB).transpose(),
            SavedFormat::id("l1b").round().quantise::<i16>(QA * QB),
        ])
        .loss_fn(|output, target| output.sigmoid().squared_error(target))
        .build(|builder, stm_inputs, ntm_inputs, output_buckets| {
            let l0f = builder.new_weights("l0f", Shape::new(hidden_size, 768), InitSettings::Zeroed);
            let expanded_factoriser = l0f.repeat(NUM_INPUT_BUCKETS);

            let mut l0 = builder.new_affine("l0", 768 * NUM_INPUT_BUCKETS, hidden_size);
            l0.weights = l0.weights + expanded_factoriser;

            let l1 = builder.new_affine("l1", 2 * hidden_size, NUM_OUTPUT_BUCKETS);

            let stm_hidden = l0.forward(stm_inputs).screlu();
            let ntm_hidden = l0.forward(ntm_inputs).screlu();
            let hidden = stm_hidden.concat(ntm_hidden);
            l1.forward(hidden).select(output_buckets)
        });

    let stricter_clipping = AdamWParams {
        max_weight: 0.99,
        min_weight: -0.99,
        ..Default::default()
    };
    trainer.optimiser.set_params_for_weight("l0w", stricter_clipping);
    trainer.optimiser.set_params_for_weight("l0f", stricter_clipping);

    let schedule = TrainingSchedule {
        net_id,
        eval_scale: SCALE as f32,
        steps: TrainingSteps {
            batch_size,
            batches_per_superbatch,
            start_superbatch: 1,
            end_superbatch,
        },
        wdl_scheduler: wdl::ConstantWDL { value: wdl_value },
        lr_scheduler: lr::CosineDecayLR {
            initial_lr,
            final_lr: initial_lr * 0.01,
            final_superbatch: end_superbatch,
        },
        save_rate,
    };

    let settings = LocalSettings {
        threads: 4,
        test_set: None,
        output_directory: "checkpoints",
        batch_queue_size: queue_size,
    };

    let data_loader = loader::DirectSequentialDataLoader::new(&path_refs);
    trainer.run(&schedule, &settings, &data_loader);
}
