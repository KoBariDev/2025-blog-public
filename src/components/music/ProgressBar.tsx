'use client'

import { useRef, useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface ProgressBarProps {
  /** 进度 0~1 */
  value: number;
  /** 拖拽是否可用 */
  disabled?: boolean;
  /** 拖拽开始时触发 */
  onSeekStart?: () => void;
  /** 拖拽/点击调整进度 */
  onSeek?: (ratio: number) => void;
  /** 拖拽结束（松手提交最终值） */
  onSeekEnd?: (ratio: number) => void;
  /** 紧凑模式（音量条等） */
  compact?: boolean;
  /** 轨道内部的填充颜色，默认跟随当前文字颜色 */
  accent?: string;
  className?: string;
  ariaLabel?: string;
}

/**
 * 类 Apple Music 进度条：细轨道 + 悬停显示圆点，支持指针拖拽
 */
export default function ProgressBar({
  value,
  disabled = false,
  onSeekStart,
  onSeek,
  onSeekEnd,
  compact = false,
  accent,
  className,
  ariaLabel,
}: ProgressBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const lastRatioRef = useRef(value);
  /* 拖拽中的即时值：直接驱动填充/滑块，不等父组件状态回流（音量 setState 会重渲染整个播放器） */
  const [dragValue, setDragValue] = useState<number | null>(null);
  /* 松手后短暂保留最终值，等父组件的播放时间/音量追上，避免滑块先弹回旧位置再跳回来 */
  const [heldValue, setHeldValue] = useState<number | null>(null);

  useEffect(() => {
    if (heldValue === null) return;
    if (Math.abs(value - heldValue) < 0.01) {
      setHeldValue(null);
      return;
    }
    const timer = window.setTimeout(() => setHeldValue(null), 800);
    return () => window.clearTimeout(timer);
  }, [heldValue, value]);

  const displayValue = dragValue ?? heldValue ?? value;
  const rounded = Math.min(
    1,
    Math.max(0, Number.isFinite(displayValue) ? displayValue : 0),
  );

  const ratioFromClientX = useCallback((clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    draggingRef.current = true;
    setHeldValue(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeekStart?.();
    const ratio = ratioFromClientX(e.clientX);
    lastRatioRef.current = ratio;
    setDragValue(ratio);
    onSeek?.(ratio);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const ratio = ratioFromClientX(e.clientX);
    lastRatioRef.current = ratio;
    setDragValue(ratio);
    onSeek?.(ratio);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setHeldValue(lastRatioRef.current);
    setDragValue(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    onSeekEnd?.(lastRatioRef.current);
  };

  const height = compact ? "h-1.5" : "h-[5px]";

  return (
    <div
      ref={trackRef}
      aria-label={ariaLabel}
      role="slider"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(rounded * 100)}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => {
        if (disabled) return;
        const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.05 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.05 : 0;
        if (!step) return;
        e.preventDefault();
        const ratio = Math.min(1, Math.max(0, rounded + step));
        lastRatioRef.current = ratio;
        setHeldValue(ratio);
        onSeek?.(ratio);
        onSeekEnd?.(ratio);
      }}
      className={cn(
        "group relative flex w-full cursor-pointer touch-none items-center py-2 -my-2 select-none outline-none",
        disabled && "cursor-default",
        className,
      )}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className={cn("w-full rounded-full overflow-hidden", height, "bg-[rgba(128,128,128,0.35)]")}>
        <div
          className="h-full rounded-full"
          style={{
            width: `${rounded * 100}%`,
            backgroundColor: accent ?? "currentColor",
          }}
        />
      </div>
      <div
        className={cn(
          /* 小圆点平时隐藏，hover/聚焦/拖动时才出现；只过渡透明度与缩放，不碰位置以免拖动滞后 */
          "absolute top-1/2 -translate-y-1/2 -translate-x-1/2 scale-50 rounded-full opacity-0 shadow-md transition-[opacity,transform] duration-150 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100",
          compact ? "h-3 w-3" : "h-3.5 w-3.5",
          dragValue !== null && "scale-125 opacity-100",
          disabled && "hidden",
        )}
        style={{
          left: `${rounded * 100}%`,
          backgroundColor: accent ?? "currentColor",
        }}
      />
    </div>
  );
}