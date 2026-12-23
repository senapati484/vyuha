"use client";

import React, { useEffect, useRef } from "react";

interface TactileToggleProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
}

/**
 * Tactile spring toggle adapted from ThreeUI Free MIT `skeuomorphic-toggle`
 * (`ModernToggle.tsx`: damping ratio ~0.67 spring with velocity-linked squash/stretch
 * and check/dash micro-mark transition). Pure DOM/CSS, zero WebGL, reduced-motion safe.
 */
export function TactileToggle({ label, checked, onToggle }: TactileToggleProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const control = btnRef.current;
    const thumb = thumbRef.current;
    if (!control || !thumb) return undefined;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const target = checked ? 1 : 0;
    let value = Number(thumb.dataset.progress ?? target);
    let velocity = Number(thumb.dataset.velocity ?? 0);
    let raf = 0;
    let last = performance.now();

    const apply = (progress: number, speed: number) => {
      const travel = Math.max(0, control.clientWidth - thumb.offsetLeft * 2 - thumb.offsetWidth);
      const lean = Math.min(1, Math.abs(speed) / 6);
      const scaleX = 1 + lean * 0.14;
      const scaleY = 1 - lean * 0.09;
      thumb.style.transformOrigin = speed >= 0 ? "right center" : "left center";
      thumb.style.transform = `translate3d(${(progress * travel).toFixed(2)}px, 0, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
    };

    if (reduceMotion) {
      thumb.dataset.progress = String(target);
      thumb.dataset.velocity = "0";
      apply(target, 0);
      return undefined;
    }

    const step = (now: number) => {
      const delta = Math.min(0.032, (now - last) / 1000);
      last = now;
      const stiffness = 210;
      const damping = 19.5;
      velocity += ((target - value) * stiffness - velocity * damping) * delta;
      value += velocity * delta;
      thumb.dataset.progress = String(value);
      thumb.dataset.velocity = String(velocity);
      apply(value, velocity);
      if (Math.abs(target - value) < 0.0006 && Math.abs(velocity) < 0.006) {
        value = target;
        velocity = 0;
        thumb.dataset.progress = String(target);
        thumb.dataset.velocity = "0";
        apply(target, 0);
        return;
      }
      raf = window.requestAnimationFrame(step);
    };

    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [checked]);

  return (
    <button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-state={checked ? "on" : "off"}
      onClick={onToggle}
      className="vyuha-toggle"
    >
      <span className="vyuha-toggle__track" aria-hidden="true" />
      <span
        ref={thumbRef}
        className="vyuha-toggle__thumb"
        aria-hidden="true"
        data-progress={checked ? "1" : "0"}
      >
        <span className="vyuha-toggle__mark">
          <svg viewBox="0 0 24 24" data-mark="check" aria-hidden="true">
            <path d="M5 12.8 9.6 17.4 19 8" />
          </svg>
          <svg viewBox="0 0 24 24" data-mark="dash" aria-hidden="true">
            <path d="M6.5 12h11" />
          </svg>
        </span>
      </span>
    </button>
  );
}
