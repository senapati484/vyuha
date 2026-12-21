//! Trains Vyuha's (768 -> 256) x 2 -> 1 SCReLU NNUE strictly from random weights
//! using `jw1912/bullet`. Byte layout matches `vyuha_search::eval::nnue::Network`.

use bullet_lib::{
    game::inputs::Chess768,
    nn::optimiser::AdamW,
    trainer::{
        save::SavedFormat,
        schedule::{lr, wdl, TrainingSchedule, TrainingSteps},
        settings::LocalSettings,
    },
    value::{loader, ValueTrainerBuilder},
};

const HIDDEN_SIZE: usize = 256;
const SCALE: i32 = 400;
const QA: i16 = 255;
const QB: i16 = 64;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mut data_path = "../datagen/data/pilot1m.data".to_string();
    let mut batch_size: usize = 16_384;
    let mut batches_per_superbatch: usize = 61;
    let mut end_superbatch: usize = 40;
    let mut initial_lr: f32 = 0.001;
    let mut wdl_value: f32 = 0.5;
    let mut save_rate: usize = 10;
    let mut queue_size: usize = 16;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--data" => {
                if let Some(v) = args.get(i + 1) { data_path = v.clone(); i += 1; }
            }
            "--batch-size" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { batch_size = v; i += 1; }
            }
            "--batches" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { batches_per_superbatch = v; i += 1; }
            }
            "--superbatches" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { end_superbatch = v; i += 1; }
            }
            "--lr" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { initial_lr = v; i += 1; }
            }
            "--wdl" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { wdl_value = v; i += 1; }
            }
            "--save-rate" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { save_rate = v; i += 1; }
            }
            "--queue" => {
                if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { queue_size = v; i += 1; }
            }
            other if !other.starts_with('-') => data_path = other.to_string(),
            other => {
                eprintln!("Unknown trainer flag: {other}");
                std::process::exit(1);
            }
        }
        i += 1;
    }

    let mut trainer = ValueTrainerBuilder::default()
        .dual_perspective()
        .optimiser(AdamW)
        .inputs(Chess768)
        .save_format(&[
            SavedFormat::id("l0w").round().quantise::<i16>(QA),
            SavedFormat::id("l0b").round().quantise::<i16>(QA),
            SavedFormat::id("l1w").round().quantise::<i16>(QB),
            SavedFormat::id("l1b").round().quantise::<i16>(QA * QB),
        ])
        .loss_fn(|output, target| output.sigmoid().squared_error(target))
        .build(|builder, stm_inputs, ntm_inputs| {
            let l0 = builder.new_affine("l0", 768, HIDDEN_SIZE);
            let l1 = builder.new_affine("l1", 2 * HIDDEN_SIZE, 1);

            let stm_hidden = l0.forward(stm_inputs).screlu();
            let ntm_hidden = l0.forward(ntm_inputs).screlu();
            let hidden = stm_hidden.concat(ntm_hidden);
            l1.forward(hidden)
        });

    let schedule = TrainingSchedule {
        net_id: "vyuha-nnue".to_string(),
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

    let data_loader = loader::DirectSequentialDataLoader::new(&[data_path.as_str()]);
    trainer.run(&schedule, &settings, &data_loader);
}
