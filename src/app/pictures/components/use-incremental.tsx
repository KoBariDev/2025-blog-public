'use client'

import { useEffect, useRef, useState } from 'react'

export const PICTURE_BATCH_SIZE = 30

/**
 * 分批渲染：先渲染一批，哨兵进入视口附近（提前 600px）再追加一批。
 * 照片再多，首屏 DOM 和图片请求都只跟一批有关，不会一次性卡死。
 * resetKey 变化（切相册/年份/排序/视图）时回到第一批。
 */
export function useIncremental(total: number, resetKey: string, batchSize = PICTURE_BATCH_SIZE) {
	const [count, setCount] = useState(batchSize)
	const sentinelRef = useRef<HTMLDivElement>(null)
	const hasMore = count < total

	useEffect(() => {
		setCount(batchSize)
	}, [resetKey, batchSize])

	useEffect(() => {
		if (!hasMore) return
		const sentinel = sentinelRef.current
		if (!sentinel) return

		// 老浏览器没有 IntersectionObserver 时直接全量，避免图片永远不出现
		if (typeof IntersectionObserver === 'undefined') {
			setCount(total)
			return
		}

		const observer = new IntersectionObserver(
			entries => {
				if (entries.some(entry => entry.isIntersecting)) {
					setCount(prev => Math.min(prev + batchSize, total))
				}
			},
			{ rootMargin: '600px 0px' }
		)
		observer.observe(sentinel)
		return () => observer.disconnect()
	}, [hasMore, count, total, batchSize])

	return { count: Math.min(count, total), hasMore, sentinelRef }
}

/** 列表末尾哨兵：滚到附近触发下一批，顺带给个加载提示 */
export function IncrementalSentinel({
	sentinelRef,
	hasMore,
	shown,
	total
}: {
	sentinelRef: React.RefObject<HTMLDivElement | null>
	hasMore: boolean
	shown: number
	total: number
}) {
	if (!hasMore) return null
	return (
		<div ref={sentinelRef} className='text-secondary flex items-center justify-center py-8 text-xs tabular-nums' aria-hidden='true'>
			加载中… {shown} / {total}
		</div>
	)
}
