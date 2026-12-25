'use client'

import { useState } from 'react'
import { DialogModal } from '@/components/dialog-modal'

type MarkdownImageProps = {
	src: string
	alt?: string
	title?: string
}

export function MarkdownImage({ src, alt = '', title = '' }: MarkdownImageProps) {
	const [display, setDisplay] = useState(false)
	const [loaded, setLoaded] = useState(false)
	const [ratio, setRatio] = useState<number>()

	const handleLoad = (img: HTMLImageElement) => {
		if (img.naturalWidth > 0) setRatio(img.naturalWidth / img.naturalHeight)
		setLoaded(true)
	}

	return (
		<>
			<span className='md-img' data-loaded={loaded} style={ratio ? { aspectRatio: `${ratio}` } : undefined}>
				<img
					src={src}
					alt={alt}
					title={title}
					loading='lazy'
					ref={img => {
						// Cached images may finish before hydration, so onLoad never fires
						if (img?.complete && img.naturalWidth > 0 && !loaded) handleLoad(img)
					}}
					onLoad={e => handleLoad(e.currentTarget)}
					onError={() => setLoaded(true)}
					onClick={() => setDisplay(true)}
					className='cursor-zoom-in'
				/>
			</span>
			<DialogModal open={display} onClose={() => setDisplay(false)} className='max-w-none bg-transparent p-0'>
				<img src={src} alt={alt} onClick={() => setDisplay(false)} className='max-h-[90vh] max-w-[92vw] cursor-zoom-out rounded-2xl object-contain' />
			</DialogModal>
		</>
	)
}
