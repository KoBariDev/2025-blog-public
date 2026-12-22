'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Layers, RotateCcw, Shuffle, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { FlatPictureItem } from './picture-lightbox'
import { SafeImage } from './safe-image'

interface RandomLayoutProps {
	items: FlatPictureItem[]
	isEditMode?: boolean
	onOpenIndex: (flatIndex: number) => void
	onDeleteSingle?: (pictureId: string, imageIndex: number | 'single') => void
}

type CardLayout = {
	x: number
	y: number
	rotation: number
}

const OFFSET_STORAGE_PREFIX = 'picture-desk-offset-'

/** 散落视图每批张数：全平台默认 15 张，用户可在底部控制条选档位，选择记 localStorage */
const SCATTER_PAGE_SIZE_OPTIONS = [10, 15, 20] as const
const SCATTER_PAGE_SIZE_DEFAULT = 15
const SCATTER_PAGE_SIZE_STORAGE_KEY = 'picture-scatter-page-size'
/** 入场分批挂载：每批张数与间隔 */
const SCATTER_MOUNT_BATCH = 5
const SCATTER_MOUNT_INTERVAL_MS = 110

const formatShortDate = (uploadedAt?: string) => {
	if (!uploadedAt) return ''
	const date = new Date(uploadedAt)
	if (Number.isNaN(date.getTime())) return uploadedAt
	const year = date.getFullYear()
	const month = String(date.getMonth() + 1).padStart(2, '0')
	const day = String(date.getDate()).padStart(2, '0')
	return `${year}.${month}.${day}`
}

const hashString = (str: string): number => {
	let hash = 2166136261
	for (let i = 0; i < str.length; i++) {
		hash ^= str.charCodeAt(i)
		hash = Math.imul(hash, 16777619)
	}
	return Math.abs(hash)
}

const seededRandom = (seed: number) => {
	let s = seed % 2147483647
	if (s <= 0) s += 2147483646
	return () => {
		s = (s * 16807) % 2147483647
		return (s - 1) / 2147483646
	}
}

const loadSavedOffset = (url: string): { x: number; y: number } => {
	if (typeof window === 'undefined') return { x: 0, y: 0 }
	try {
		const saved = localStorage.getItem(`${OFFSET_STORAGE_PREFIX}${url}`)
		if (saved) {
			const parsed = JSON.parse(saved)
			return { x: Number(parsed.x) || 0, y: Number(parsed.y) || 0 }
		}
	} catch {
		// ignore storage errors
	}
	return { x: 0, y: 0 }
}

const saveOffset = (url: string, offset: { x: number; y: number }) => {
	try {
		localStorage.setItem(`${OFFSET_STORAGE_PREFIX}${url}`, JSON.stringify(offset))
	} catch {
		// ignore storage errors
	}
}

const clearOffsets = (urls: string[]) => {
	try {
		urls.forEach(url => localStorage.removeItem(`${OFFSET_STORAGE_PREFIX}${url}`))
	} catch {
		// ignore storage errors
	}
}

/**
 * Generates an organic, well-spread jittered-grid layout across the usable viewport
 * so photos feel casually scattered on a desk without clumping into a single pile.
 */
const computeSpreadLayouts = (items: FlatPictureItem[], width: number, height: number, seedOffset: number): CardLayout[] => {
	const count = items.length
	if (count === 0 || !width || !height) return []

	const isMobile = width < 640
	// padX/topPad/bottomPad 是卡片中心的可达边界：移动端工具栏三行约占顶部 260px，
	// 底部控制条约占 80px，中心边界留足后卡片不再溢出遮挡工具栏/控制条
	const padX = isMobile ? 72 : Math.min(180, width * 0.14)
	const topPad = isMobile ? 292 : 190
	const bottomPad = isMobile ? 142 : 150

	const usableW = Math.max(width - padX * 2, 120)
	const usableH = Math.max(height - topPad - bottomPad, 220)

	// Pick grid dimensions matching the usable canvas aspect ratio
	const aspect = usableW / usableH
	const cols = Math.max(1, Math.round(Math.sqrt(count * aspect)))
	const rows = Math.max(1, Math.ceil(count / cols))

	const cellW = usableW / cols
	const cellH = usableH / rows

	// Deterministically shuffle slot indices so photos don't sit in rigid reading order
	const rng = seededRandom(1337 + seedOffset * 9973 + count * 31)
	const slotIndices = Array.from({ length: cols * rows }, (_, i) => i)
	for (let i = slotIndices.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1))
		;[slotIndices[i], slotIndices[j]] = [slotIndices[j], slotIndices[i]]
	}

	return items.map((item, idx) => {
		const slot = slotIndices[idx % slotIndices.length]
		const col = slot % cols
		const row = Math.floor(slot / cols)

		const itemRng = seededRandom(hashString(item.url) + seedOffset * 4999 + idx * 17)
		const jitterX = (itemRng() - 0.5) * cellW * 0.52
		const jitterY = (itemRng() - 0.5) * cellH * 0.48
		const rotation = (itemRng() - 0.5) * 20 // gentle -10deg to +10deg

		const rawX = padX + (col + 0.5) * cellW + jitterX
		const rawY = topPad + (row + 0.5) * cellH + jitterY
		// 抖动后仍钳制在中心边界内，卡片边缘不越出画布/工具栏/控制条区域
		const x = Math.min(Math.max(rawX, padX), width - padX)
		const y = Math.min(Math.max(rawY, topPad), height - bottomPad)

		return { x, y, rotation }
	})
}

interface PolaroidCardProps {
	item: FlatPictureItem
	index: number
	layout: CardLayout
	zIndex: number
	resetToken: number
	constraintsRef: React.RefObject<HTMLDivElement | null>
	isEditMode: boolean
	isCompact: boolean
	onBringToFront: () => number
	onOpen: () => void
	onDeleteSingle?: (pictureId: string, imageIndex: number | 'single') => void
}

function PolaroidCard({
	item,
	index,
	layout,
	zIndex,
	resetToken,
	constraintsRef,
	isEditMode,
	isCompact,
	onBringToFront,
	onOpen,
	onDeleteSingle
}: PolaroidCardProps) {
	// 拖拽全程只写 DOM transform，不走 React state，iPad 上零重渲染跟手
	const cardRef = useRef<HTMLDivElement>(null)
	const innerRef = useRef<HTMLDivElement>(null)
	const offsetRef = useRef<{ x: number; y: number }>(loadSavedOffset(item.url))
	const dragRef = useRef<{ pointerId: number; startX: number; startY: number; startOffset: { x: number; y: number }; moved: boolean } | null>(null)
	const layoutRef = useRef(layout)
	layoutRef.current = layout

	const applyTransform = () => {
		const el = cardRef.current
		if (!el) return
		const { x, y } = offsetRef.current
		el.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${y}px, 0)`
	}

	const applyInner = (scale: number, rotation: number) => {
		const el = innerRef.current
		if (el) el.style.transform = `rotate(${rotation}deg) scale(${scale})`
	}

	useEffect(() => {
		applyTransform()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	useEffect(() => {
		if (resetToken > 0) {
			offsetRef.current = { x: 0, y: 0 }
			applyTransform()
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [resetToken])

	// 布局变化（洗牌/换一批/窗口尺寸）时旋转跟随，位置靠 left/top 过渡
	useEffect(() => {
		if (!dragRef.current) applyInner(1, layout.rotation)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [layout.rotation])

	const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		if (e.button !== undefined && e.button !== 0) return
		const el = cardRef.current
		if (!el) return
		// 被拖照片置顶：直接写 zIndex，不触发整表重渲染
		el.style.zIndex = String(onBringToFront())
		el.setPointerCapture(e.pointerId)
		el.style.transition = 'none'
		el.style.cursor = 'grabbing'
		dragRef.current = {
			pointerId: e.pointerId,
			startX: e.clientX,
			startY: e.clientY,
			startOffset: { ...offsetRef.current },
			moved: false
		}
		applyInner(1.07, 0)
	}

	const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
		const drag = dragRef.current
		if (!drag || e.pointerId !== drag.pointerId) return
		const dx = e.clientX - drag.startX
		const dy = e.clientY - drag.startY
		if (Math.hypot(dx, dy) > 6) drag.moved = true
		if (!drag.moved) return

		// 钳制在画布内，照片中心不拖出屏幕
		const box = constraintsRef.current
		const margin = 56
		const { x: layoutX, y: layoutY } = layoutRef.current
		let nextX = drag.startOffset.x + dx
		let nextY = drag.startOffset.y + dy
		if (box) {
			nextX = Math.min(Math.max(nextX, margin - layoutX), box.clientWidth - margin - layoutX)
			nextY = Math.min(Math.max(nextY, margin - layoutY), box.clientHeight - margin - layoutY)
		}
		offsetRef.current = { x: nextX, y: nextY }
		applyTransform()
	}

	const endDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
		const drag = dragRef.current
		if (!drag || e.pointerId !== drag.pointerId) return
		dragRef.current = null
		const el = cardRef.current
		if (el) {
			el.style.transition = ''
			el.style.cursor = ''
			if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
		}
		applyInner(1, layoutRef.current.rotation)
		if (!cancelled && !drag.moved) {
			onOpen()
		} else if (drag.moved) {
			saveOffset(item.url, offsetRef.current)
		}
	}

	const cardWidth = isCompact ? 132 : 224

	return (
		<div
			ref={cardRef}
			onPointerDown={handlePointerDown}
			onPointerMove={handlePointerMove}
			onPointerUp={e => endDrag(e, false)}
			onPointerCancel={e => endDrag(e, true)}
			onPointerEnter={e => {
				if (e.pointerType === 'mouse' && !dragRef.current) applyInner(1.04, layoutRef.current.rotation * 0.35)
			}}
			onPointerLeave={e => {
				if (e.pointerType === 'mouse' && !dragRef.current) applyInner(1, layoutRef.current.rotation)
			}}
			style={{
				width: cardWidth,
				zIndex,
				left: layout.x,
				top: layout.y,
				transform: `translate(-50%, -50%) translate3d(${offsetRef.current.x}px, ${offsetRef.current.y}px, 0)`,
				transition: 'left 0.5s cubic-bezier(0.22, 1, 0.36, 1), top 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
				willChange: 'transform'
			}}
			className='group pointer-events-auto absolute cursor-grab touch-none select-none'>
			<motion.div
				ref={innerRef}
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				transition={{ duration: 0.35, delay: Math.min((index % SCATTER_MOUNT_BATCH) * 0.035, 0.35), ease: 'easeOut' }}
				style={{ transform: `rotate(${layout.rotation}deg)`, transition: 'transform 0.25s ease-out, box-shadow 0.3s' }}
				className={cn(
					'relative rounded-2xl border border-white/90 bg-white/95 p-2.5 pb-3',
					'shadow-[0_14px_34px_-10px_rgba(0,0,0,0.2),0_2px_8px_rgba(0,0,0,0.06)]',
					'group-hover:shadow-[0_22px_44px_-10px_rgba(0,0,0,0.26)]'
				)}>
				{/* Photo frame */}
				<div className='relative aspect-4/3 w-full overflow-hidden rounded-xl bg-black/5'>
					{/* 散落卡片绝对定位+互相重叠，Safari 的 lazy 触发不可靠，窗口内直接 eager */}
					<SafeImage
						src={item.url}
						alt={item.description || 'picture'}
						eager
						className='pointer-events-none h-full w-full object-cover'
					/>

					{/* Multi-image badge */}
					{item.groupCount > 1 && (
						<div className='pointer-events-none absolute top-2 left-2 flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md'>
							<Layers className='h-2.5 w-2.5' />
							<span>
								{item.groupPosition}/{item.groupCount}
							</span>
						</div>
					)}
				</div>

				{/* Polaroid bottom chin */}
				<div className='mt-2.5 px-1'>
					<p className='truncate text-xs font-medium text-neutral-700'>
						{item.description || formatShortDate(item.uploadedAt) || '生活碎片'}
					</p>
					{item.description && item.uploadedAt && (
						<p className='mt-0.5 text-[10px] text-neutral-400 tabular-nums'>{formatShortDate(item.uploadedAt)}</p>
					)}
				</div>

				{/* Edit mode delete button */}
				{isEditMode && onDeleteSingle && (
					<button
						type='button'
						onPointerDown={e => e.stopPropagation()}
						onPointerUp={e => e.stopPropagation()}
						onClick={e => {
							e.stopPropagation()
							onDeleteSingle(item.pictureId, item.imageIndex)
						}}
						className='absolute -top-2 -right-2 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-white shadow-md transition-transform hover:scale-110 hover:bg-red-600'
						title='删除图片'>
						<X className='h-3.5 w-3.5' />
					</button>
				)}
			</motion.div>
		</div>
	)
}

export const RandomLayout = ({ items, isEditMode = false, onOpenIndex, onDeleteSingle }: RandomLayoutProps) => {
	const containerRef = useRef<HTMLDivElement>(null)
	const [viewport, setViewport] = useState({ width: 0, height: 0 })
	const [seedOffset, setSeedOffset] = useState(0)
	const [resetToken, setResetToken] = useState(0)
	const [pageOffset, setPageOffset] = useState(0)
	const [mountedCount, setMountedCount] = useState(SCATTER_MOUNT_BATCH)
	const [pageSize, setPageSize] = useState<number>(SCATTER_PAGE_SIZE_DEFAULT)
	const topZRef = useRef(20)

	// 恢复上次选的档位（非法值回默认）
	useEffect(() => {
		try {
			const saved = Number(localStorage.getItem(SCATTER_PAGE_SIZE_STORAGE_KEY))
			if ((SCATTER_PAGE_SIZE_OPTIONS as readonly number[]).includes(saved)) setPageSize(saved)
		} catch {
			// ignore storage errors
		}
	}, [])

	const handlePageSizeChange = (size: number) => {
		setPageSize(size)
		try {
			localStorage.setItem(SCATTER_PAGE_SIZE_STORAGE_KEY, String(size))
		} catch {
			// ignore storage errors
		}
	}

	// 当前批次（轮换窗口）：items 变化时回到第一批
	const pageItems = useMemo(() => {
		if (items.length <= pageSize) return items.map((item, index) => ({ item, index }))
		const start = pageOffset % items.length
		return Array.from({ length: pageSize }, (_, i) => {
			const index = (start + i) % items.length
			return { item: items[index], index }
		})
	}, [items, pageOffset, pageSize])

	useEffect(() => {
		setPageOffset(0)
	}, [items, pageSize])

	// 分批入场：先挂一批，间隔追加，直到本批全挂完
	useEffect(() => {
		setMountedCount(SCATTER_MOUNT_BATCH)
		if (pageItems.length <= SCATTER_MOUNT_BATCH) return
		const timer = window.setInterval(() => {
			setMountedCount(prev => {
				const next = prev + SCATTER_MOUNT_BATCH
				if (next >= pageItems.length) window.clearInterval(timer)
				return Math.min(next, pageItems.length)
			})
		}, SCATTER_MOUNT_INTERVAL_MS)
		return () => window.clearInterval(timer)
	}, [pageItems, seedOffset])

	useEffect(() => {
		const updateViewport = () => {
			setViewport({
				width: window.innerWidth,
				height: window.innerHeight
			})
		}

		updateViewport()
		window.addEventListener('resize', updateViewport)
		return () => window.removeEventListener('resize', updateViewport)
	}, [])

	const layouts = useMemo(
		() => computeSpreadLayouts(pageItems.map(p => p.item), viewport.width, viewport.height, seedOffset),
		[pageItems, viewport.width, viewport.height, seedOffset]
	)

	// 置顶只递增计数器并返回 zIndex，卡片直接写 DOM，不重渲染整表
	const handleBringToFront = () => {
		topZRef.current += 1
		return topZRef.current
	}

	const handleShuffle = () => {
		clearOffsets(items.map(i => i.url))
		setResetToken(t => t + 1)
		setSeedOffset(s => s + 1)
	}

	const handleReset = () => {
		clearOffsets(items.map(i => i.url))
		setResetToken(t => t + 1)
		setSeedOffset(0)
	}

	if (!items.length || !viewport.width || !viewport.height) {
		return null
	}

	const isCompact = viewport.width < 640

	return (
		<>
			{/* Full-screen interactive desk canvas */}
			<div ref={containerRef} className='fixed inset-0 z-10 overflow-hidden'>
				{pageItems.slice(0, mountedCount).map(({ item, index }, pageIndex) => {
					const key = `${item.pictureId}-${item.imageIndex}-${item.url}`
					const layout = layouts[pageIndex]
					if (!layout) return null

					return (
						<PolaroidCard
							key={key}
							item={item}
							index={pageIndex}
							layout={layout}
							zIndex={pageIndex + 1}
							resetToken={resetToken}
							constraintsRef={containerRef}
							isEditMode={isEditMode}
							isCompact={isCompact}
							onBringToFront={handleBringToFront}
							onOpen={() => onOpenIndex(index)}
							onDeleteSingle={onDeleteSingle}
						/>
					)
				})}
			</div>

			{/* Bottom floating desk controls */}
			<motion.div
				initial={{ opacity: 0, y: 16 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.3 }}
				// sm–xl 右下角有 293px 宽音乐卡（距右 16px）：工具栏居中于其左侧剩余空间并限宽，避免右边被遮挡；xl 以上空间足够恢复全屏居中
				className='border-border bg-card fixed bottom-6 left-1/2 z-40 flex w-max max-w-[calc(100vw-8rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-full border px-2 py-1.5 shadow-lg backdrop-blur-md [scrollbar-width:none] sm:left-[calc((100vw-19.3125rem)/2)] sm:max-w-[calc(100vw-20.3125rem)] sm:gap-1 xl:left-1/2 xl:max-w-[calc(100vw-1rem)] [&::-webkit-scrollbar]:hidden'>
				<button
					type='button'
					onClick={handleShuffle}
					className='text-primary hover:bg-brand/15 flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:px-3.5'>
					<Shuffle className='h-3.5 w-3.5 shrink-0' />
					<span>重新散落</span>
				</button>
				<span className='bg-border h-3.5 w-px shrink-0' />
				<button
					type='button'
					onClick={handleReset}
					className='text-secondary hover:text-primary flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs whitespace-nowrap transition-colors hover:bg-black/5'>
					<RotateCcw className='h-3.5 w-3.5 shrink-0' />
					<span>复位</span>
				</button>
				<span className='bg-border h-3.5 w-px shrink-0' />
				{/* 档位紧挨「换一批」左侧：每批张数决定换一批的步长 */}
				<div className='flex shrink-0 items-center gap-0.5' role='group' aria-label='每批张数'>
					<span className='text-secondary pr-0.5 pl-1 text-[11px] whitespace-nowrap'>每批</span>
					{SCATTER_PAGE_SIZE_OPTIONS.map(size => (
						<button
							key={size}
							type='button'
							onClick={() => handlePageSizeChange(size)}
							aria-pressed={pageSize === size}
							className={cn(
								'shrink-0 rounded-full px-2 py-1 text-xs whitespace-nowrap tabular-nums transition-colors',
								pageSize === size ? 'bg-brand font-medium text-white' : 'text-secondary hover:text-primary hover:bg-brand/15'
							)}>
							{size}
						</button>
					))}
				</div>
				{items.length > pageSize && (
					<button
						type='button'
						onClick={() => setPageOffset(prev => prev + pageSize)}
						className='text-primary hover:bg-brand/15 flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:px-3.5'>
						<Layers className='h-3.5 w-3.5 shrink-0' />
						<span className='tabular-nums'>
							换一批 {Math.min(pageOffset + pageSize, items.length)}/{items.length}
						</span>
					</button>
				)}
				<span className='bg-border hidden h-3.5 w-px xl:inline-block' />
				<span className='text-secondary hidden pr-2.5 pl-1 text-[11px] whitespace-nowrap xl:inline-block'>拖动摆拍 · 点击查看大图</span>
			</motion.div>
		</>
	)
}
