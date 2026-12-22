'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'

interface VirtualListOptions {
	/** 滚动容器 */
	listRef: RefObject<HTMLElement | null>
	/** 总行数（搜索过滤后的数量） */
	count: number
	/** 每行占高（行高 + 间距），行必须等高 */
	pitch: number
	/** 上下额外渲染行数 */
	overscan?: number
	/** 拖拽中的行索引：滚出窗口也不卸载，保证拖拽 transform 不丢 */
	pinnedIndex?: number | null
}

/**
 * 长列表窗口化（全部音乐 789 首）：只渲染可见区 + 上下缓冲行，
 * 总高由占位容器撑开。滚动时仅当窗口起止变化才 setState，
 * 且行组件 memo 化，iPad Safari 滑动不卡。
 */
export function useVirtualList({ listRef, count, pitch, overscan = 8, pinnedIndex = null }: VirtualListOptions) {
	const [range, setRange] = useState({ start: 0, end: Math.min(count, 24) })
	const rangeRef = useRef(range)
	rangeRef.current = range

	useEffect(() => {
		const list = listRef.current
		if (!list) return
		let raf = 0
		const update = () => {
			raf = 0
			const start = Math.max(0, Math.floor(list.scrollTop / pitch) - overscan)
			const end = Math.min(count, Math.ceil((list.scrollTop + list.clientHeight) / pitch) + overscan)
			const prev = rangeRef.current
			if (start !== prev.start || end !== prev.end) setRange({ start, end })
		}
		const schedule = () => {
			if (!raf) raf = requestAnimationFrame(update)
		}
		update()
		list.addEventListener('scroll', schedule, { passive: true })
		const ro = new ResizeObserver(schedule)
		ro.observe(list)
		return () => {
			if (raf) cancelAnimationFrame(raf)
			list.removeEventListener('scroll', schedule)
			ro.disconnect()
		}
	}, [listRef, count, pitch, overscan])

	// count 变小（搜索过滤）时窗口可能越界，渲染时钳制
	const start = Math.min(range.start, Math.max(0, count - 1))
	const end = Math.min(Math.max(range.end, start), count)
	const indices: number[] = []
	for (let i = start; i < end; i++) indices.push(i)
	if (pinnedIndex !== null && pinnedIndex >= 0 && pinnedIndex < count && (pinnedIndex < start || pinnedIndex >= end)) {
		indices.push(pinnedIndex)
		indices.sort((a, b) => a - b)
	}
	return { indices, totalHeight: count * pitch }
}
