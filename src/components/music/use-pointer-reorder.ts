'use client'

import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'

interface PointerReorderOptions {
	/** 滚动容器，行元素需带 data-drag-row 与 data-drag-index（原始索引）属性且等高 */
	listRef: RefObject<HTMLElement | null>
	onReorder: (fromIndex: number, toIndex: number) => void
	/** 总行数（虚拟列表下 DOM 里只有窗口内的行，靠它钳制目标位置） */
	count: number
	/** 每行占高（行高 + 间距） */
	pitch: number
	/** 拖拽开始/结束回调：开始时传入被拖行索引供虚拟列表钉住不卸载，结束传 null */
	onDragIndexChange?: (index: number | null) => void
}

interface DragState {
	from: number
	to: number
	startY: number
	lastY: number
	scrollStart: number
	raf: number
}

/**
 * 长列表拖拽排序（全部音乐 789 首，虚拟列表）：不用 motion Reorder 的全量 layout 动画，
 * 拖动中不触发 React 状态更新，只用 transform 移动被拖行与窗口内让位行，
 * 未渲染的行不处理（滚入窗口时下一帧 applyDrag 会补上让位），松手提交一次顺序。
 */
export function usePointerReorder({ listRef, onReorder, count, pitch, onDragIndexChange }: PointerReorderOptions) {
	const dragRef = useRef<DragState | null>(null)
	const onReorderRef = useRef(onReorder)
	onReorderRef.current = onReorder
	const countRef = useRef(count)
	countRef.current = count
	const onDragIndexChangeRef = useRef(onDragIndexChange)
	onDragIndexChangeRef.current = onDragIndexChange

	const applyDrag = useCallback((clientY: number) => {
		const drag = dragRef.current
		const list = listRef.current
		if (!drag || !list) return
		const dy = clientY - drag.startY + (list.scrollTop - drag.scrollStart)
		drag.to = Math.max(0, Math.min(countRef.current - 1, drag.from + Math.round(dy / pitch)))
		// 只处理窗口内已渲染的行（约 30 行）；新滚入的行在此补上让位 transform
		for (const el of list.querySelectorAll<HTMLElement>('[data-drag-row]')) {
			const i = Number(el.dataset.dragIndex)
			if (i === drag.from) {
				el.style.transition = 'none'
				el.style.transform = `translate3d(0, ${dy}px, 0) scale(1.01)`
				continue
			}
			const shift = drag.from < i && i <= drag.to ? -pitch : drag.to <= i && i < drag.from ? pitch : 0
			el.style.transition = 'transform 180ms ease'
			el.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : ''
		}
	}, [listRef, pitch])

	const endDrag = useCallback((commit: boolean) => {
		const drag = dragRef.current
		if (!drag) return
		dragRef.current = null
		cancelAnimationFrame(drag.raf)
		window.removeEventListener('pointermove', onMove)
		window.removeEventListener('pointerup', onUp)
		window.removeEventListener('pointercancel', onCancel)
		const list = listRef.current
		if (list) {
			for (const el of list.querySelectorAll<HTMLElement>('[data-drag-row]')) {
				el.style.transform = ''
				el.style.transition = ''
				el.style.zIndex = ''
				el.style.boxShadow = ''
				el.style.willChange = ''
			}
		}
		onDragIndexChangeRef.current?.(null)
		if (commit && drag.to !== drag.from) onReorderRef.current(drag.from, drag.to)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [listRef])

	const onMove = useCallback((e: PointerEvent) => {
		const drag = dragRef.current
		if (!drag) return
		drag.lastY = e.clientY
		applyDrag(e.clientY)
	}, [applyDrag])
	const onUp = useCallback(() => endDrag(true), [endDrag])
	const onCancel = useCallback(() => endDrag(false), [endDrag])

	// 组件卸载时若还在拖，清理监听
	useEffect(() => () => endDrag(false), [endDrag])

	const startDrag = useCallback((e: ReactPointerEvent, index: number) => {
		const list = listRef.current
		if (!list || dragRef.current) return
		if (e.pointerType === 'mouse' && e.button !== 0) return
		const row = list.querySelector<HTMLElement>(`[data-drag-index="${index}"]`)
		if (!row) return
		e.preventDefault()
		const drag: DragState = {
			from: index,
			to: index,
			startY: e.clientY,
			lastY: e.clientY,
			scrollStart: list.scrollTop,
			raf: 0,
		}
		dragRef.current = drag
		// 钉住被拖行：边缘自动滚动滚出窗口时也不卸载
		onDragIndexChangeRef.current?.(index)
		row.style.zIndex = '20'
		row.style.boxShadow = '0 10px 28px rgba(0, 0, 0, 0.35)'
		row.style.willChange = 'transform'
		window.addEventListener('pointermove', onMove, { passive: true })
		window.addEventListener('pointerup', onUp)
		window.addEventListener('pointercancel', onCancel)
		// 拖到列表边缘自动滚动，方便跨长距离；每帧重贴让位，覆盖新滚入的行
		const tick = () => {
			if (dragRef.current !== drag) return
			const rect = list.getBoundingClientRect()
			const edge = 56
			let delta = 0
			if (drag.lastY < rect.top + edge) delta = -Math.ceil((rect.top + edge - drag.lastY) / 4)
			else if (drag.lastY > rect.bottom - edge) delta = Math.ceil((drag.lastY - (rect.bottom - edge)) / 4)
			if (delta !== 0) list.scrollTop += delta
			applyDrag(drag.lastY)
			drag.raf = requestAnimationFrame(tick)
		}
		drag.raf = requestAnimationFrame(tick)
	}, [listRef, onMove, onUp, onCancel, applyDrag])

	return startDrag
}
