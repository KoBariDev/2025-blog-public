'use client'
import { PropsWithChildren, useEffect } from 'react'
import { useCenterInit } from '@/hooks/use-center'
import { ThemeBackground } from './backgrounds/theme-background'
import NavCard from '@/components/nav-card'
import { Toaster } from 'sonner'
import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react'
import { useSize, useSizeInit } from '@/hooks/use-size'
import { getActiveThemeId, useConfigStore } from '@/stores/config-store'
import { applyThemeToDocument } from '@/config/themes'
import { ScrollTopButton } from '@/components/scroll-top-button'
import MusicCard from '@/components/music-card'
import { initMusicEngine } from '@/stores/music-store'
import { CommandPalette } from '@/components/command-palette'
import { BambooScrollRail } from '@/components/bamboo-scroll-rail'

export default function Layout({ children }: PropsWithChildren) {
	useCenterInit()
	useSizeInit()
	const { cardStyles, siteContent, regenerateKey } = useConfigStore()
	const { maxSM, init } = useSize()
	const activeThemeId = getActiveThemeId(siteContent)

	useEffect(() => {
		applyThemeToDocument(activeThemeId)
	}, [activeThemeId])

	// 全局音乐引擎只初始化一次，页面切换不中断播放
	useEffect(() => {
		initMusicEngine()
	}, [])

	const backgroundImages = (siteContent.backgroundImages ?? []) as Array<{ id: string; url: string }>
	const currentBackgroundImageId = siteContent.currentBackgroundImageId
	const currentBackgroundImage =
		currentBackgroundImageId && currentBackgroundImageId.trim() ? backgroundImages.find(item => item.id === currentBackgroundImageId) : null

	return (
		<>
			<Toaster
				position='bottom-right'
				richColors
				icons={{
					success: <CircleCheckIcon className='size-4' />,
					info: <InfoIcon className='size-4' />,
					warning: <TriangleAlertIcon className='size-4' />,
					error: <OctagonXIcon className='size-4' />,
					loading: <Loader2Icon className='size-4 animate-spin' />
				}}
				style={
					{
						'--border-radius': '12px'
					} as React.CSSProperties
				}
			/>
			{currentBackgroundImage && (
				<div
					className='fixed inset-0 z-0 overflow-hidden'
					style={{
						backgroundImage: `url(${currentBackgroundImage.url})`,
						backgroundSize: 'cover',
						backgroundPosition: 'center',
						backgroundRepeat: 'no-repeat'
					}}
				/>
			)}
			{!currentBackgroundImage && (
				<ThemeBackground themeId={activeThemeId} bubbleColors={siteContent.backgroundColors} regenerateKey={regenerateKey} />
			)}

			<main className='relative z-10 h-full'>
				{children}
				<NavCard />

				{cardStyles.musicCard?.enabled !== false && <MusicCard />}
			</main>

			<CommandPalette />

			{activeThemeId === 'bamboo-ink' && <BambooScrollRail />}

			{maxSM && init && <ScrollTopButton className='bg-brand/20 fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 grid h-12 w-12 place-items-center p-0 shadow-md' />}
		</>
	)
}
