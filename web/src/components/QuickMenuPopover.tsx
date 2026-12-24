"use client";

import React from "react";
import {
  Keyboard,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  Palette,
  Sun,
} from "lucide-react";

interface QuickMenuPopoverProps {
  dark: boolean;
  zenMode: boolean;
  signedIn: boolean;
  onCustomize: () => void;
  onToggleDark: () => void;
  onToggleZen: () => void;
  onShowShortcuts: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

export function QuickMenuPopover({
  dark,
  zenMode,
  signedIn,
  onCustomize,
  onToggleDark,
  onToggleZen,
  onShowShortcuts,
  onSignOut,
  onClose,
}: QuickMenuPopoverProps) {
  const rows = [
    {
      label: "Board & Pieces",
      Icon: Palette,
      action: () => {
        onCustomize();
        onClose();
      },
    },
    {
      label: dark ? "Light Theme" : "Dark Theme",
      Icon: dark ? Sun : Moon,
      action: () => {
        onToggleDark();
        onClose();
      },
    },
    {
      label: zenMode ? "Exit Focus Mode" : "Focus Mode (Z)",
      Icon: zenMode ? Minimize2 : Maximize2,
      action: () => {
        onToggleZen();
        onClose();
      },
    },
    {
      label: "Keyboard Shortcuts",
      Icon: Keyboard,
      action: () => {
        onShowShortcuts();
        onClose();
      },
    },
  ];

  return (
    <div
      role="menu"
      aria-label="Quick settings"
      className="anim-panel-reveal w-[216px] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.62)]"
    >
      {rows.map(({ label, Icon, action }) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          onClick={action}
          className="btn-tactile flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-[var(--surface-subtle)] hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
        >
          <Icon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>{label}</span>
        </button>
      ))}
      {signedIn && (
        <>
          <div className="my-1 border-t border-[var(--border-hairline)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onSignOut();
              onClose();
            }}
            className="btn-tactile flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-400"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </>
      )}
    </div>
  );
}
