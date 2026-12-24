'use client'

import { useEffect } from 'react'
import { RoamingPenguin } from './penguin-ice-canvas'

const BLOBS = [
	{
		className: 'lg-blob-a',
		style: {
			width: '52vw',
			height: '52vw',
			left: '-14vw',
			top: '-20vh',
			background: 'radial-gradient(circle, rgba(100,210,255,0.85), rgba(100,210,255,0) 68%)'
		}
	},
	{
		className: 'lg-blob-b',
		style: { width: '46vw', height: '46vw', right: '-12vw', top: '-14vh', background: 'radial-gradient(circle, rgba(191,90,242,0.72), rgba(191,90,242,0) 68%)' }
	},
	{
		className: 'lg-blob-c',
		style: { width: '40vw', height: '40vw', left: '24vw', top: '34vh', background: 'radial-gradient(circle, rgba(255,100,130,0.62), rgba(255,100,130,0) 68%)' }
	},
	{
		className: 'lg-blob-d',
		style: {
			width: '38vw',
			height: '38vw',
			right: '6vw',
			bottom: '-18vh',
			background: 'radial-gradient(circle, rgba(255,214,10,0.58), rgba(255,214,10,0) 68%)'
		}
	},
	{
		className: 'lg-blob-e',
		style: { width: '42vw', height: '42vw', left: '-10vw', bottom: '-22vh', background: 'radial-gradient(circle, rgba(48,209,88,0.6), rgba(48,209,88,0) 68%)' }
	}
] as const

const GLASS_LINES = ['咕咕嘎嘎！', '玻璃好亮呀~', '凑企鹅巡逻中 🐧', '滑——好滑！', '今天也要开心哦', '嘎！被发现了', '想吃小鱼干…']

/**
 * 液态玻璃背景：极光色块缓慢漂移，给玻璃卡片提供可“弯折”的彩色内容；
 * 指针位置写入 --lg-px/--lg-py，卡片高光随之游走。仅本主题挂载，
 * 卸载时清掉变量，不影响其他主题。
 */
export default function LiquidGlassAurora() {
	useEffect(() => {
		const root = document.documentElement
		let raf = 0
		let pending: { x: number; y: number } | null = null

		const onPointerMove = (e: PointerEvent) => {
			pending = { x: e.clientX, y: e.clientY }
			if (raf) return
			raf = requestAnimationFrame(() => {
				raf = 0
				if (!pending) return
				root.style.setProperty('--lg-px', `${pending.x}px`)
				root.style.setProperty('--lg-py', `${pending.y}px`)
				pending = null
			})
		}

		window.addEventListener('pointermove', onPointerMove, { passive: true })
		return () => {
			window.removeEventListener('pointermove', onPointerMove)
			cancelAnimationFrame(raf)
			root.style.removeProperty('--lg-px')
			root.style.removeProperty('--lg-py')
		}
	}, [])

	return (
		<>
			<div aria-hidden='true' className='lg-aurora pointer-events-none fixed inset-0 z-0 overflow-hidden'>
				{BLOBS.map(blob => (
					<div key={blob.className} className={`lg-blob ${blob.className}`} style={blob.style} />
				))}
			</div>
			<RoamingPenguin lines={GLASS_LINES} />
		</>
	)
}
