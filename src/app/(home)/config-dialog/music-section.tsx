'use client'

import { useRef, useState } from 'react'
import { Reorder, useDragControls } from 'motion/react'
import { GripVertical, Plus, Trash2 } from 'lucide-react'
import type { SiteContent } from '@/stores/config-store'
import { Select } from '@/components/select'
import { Input } from '@/components/ui/input'

interface MusicSectionProps {
	formData: SiteContent
	setFormData: React.Dispatch<React.SetStateAction<SiteContent>>
}

type PlaylistConfig = { id: string; name: string; server: 'netease' | 'tencent' }

const inputCls =
	'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-primary outline-none transition focus:border-sky-300'

interface PlaylistRowProps {
	playlist: PlaylistConfig
	onUpdate: (patch: Partial<PlaylistConfig>) => void
	onRemove: () => void
}

/* 行 UI 照抄社交外链 SocialButtonRow：拖拽手柄 + 行卡片 + 删除按钮 */
function PlaylistRow({ playlist, onUpdate, onRemove }: PlaylistRowProps) {
	const dragControls = useDragControls()

	return (
		<Reorder.Item
			value={playlist}
			dragListener={false}
			dragControls={dragControls}
			whileDrag={{ scale: 1.01, boxShadow: '0 10px 28px rgba(15, 23, 42, 0.12)', zIndex: 20 }}
			transition={{ type: 'spring', stiffness: 460, damping: 34 }}
			className='relative flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/75 px-2.5 py-2 transition-colors hover:border-slate-300/80 hover:bg-slate-50'>
			{/* Drag handle */}
			<button
				type='button'
				onPointerDown={e => dragControls.start(e)}
				title='按住拖拽排序'
				aria-label='拖拽排序'
				className='flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-600 active:cursor-grabbing'>
				<GripVertical className='h-4 w-4' />
			</button>

			<Select
				value={playlist.server ?? 'netease'}
				onChange={value => onUpdate({ server: value as 'netease' | 'tencent' })}
				className='w-[96px] shrink-0'
				options={[
					{ value: 'netease', label: '网易云' },
					{ value: 'tencent', label: 'QQ音乐' }
				]}
			/>

			<div className='flex min-w-0 flex-1 items-center gap-2'>
				<Input
					type='text'
					value={playlist.name}
					onChange={e => onUpdate({ name: e.target.value })}
					placeholder='歌单名称'
					className='min-w-0 flex-1 py-1.5 text-xs'
				/>
				<Input
					type='text'
					value={playlist.id}
					onChange={e => onUpdate({ id: e.target.value.trim() })}
					placeholder='歌单 ID'
					className='w-32 shrink-0 py-1.5 text-xs sm:w-40'
				/>
			</div>

			<button
				type='button'
				onClick={onRemove}
				title='删除'
				aria-label='删除歌单'
				className='flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500'>
				<Trash2 className='h-3.5 w-3.5' />
			</button>
		</Reorder.Item>
	)
}

export function MusicSection({ formData, setFormData }: MusicSectionProps) {
	const music = formData.music ?? { api: '', playlists: [] }
	// 注意：不能 map 成新对象——Reorder 按 value 对象身份追踪、行 key 也按身份分配，
	// 每次渲染换新对象会让拖拽中的行重挂载，拖一格就断（社交外链 key 用稳定 id 故无此问题）
	const playlists = (music.playlists ?? []) as PlaylistConfig[]

	const update = (patch: Partial<typeof music>) =>
		setFormData(prev => ({ ...prev, music: { ...(prev.music ?? { api: '', playlists: [] }), ...patch } }))
	const updatePlaylist = (i: number, patch: Partial<PlaylistConfig>) =>
		update({ playlists: playlists.map((p, j) => (j === i ? { ...p, ...patch } : p)) })

	// 行 key 必须与歌单对象身份无关：编辑时 updatePlaylist 会生成新对象，
	// 若按对象身份分配 key，行会重挂载、输入框失焦（iPad 上打一个字键盘就消失）。
	// 用与 playlists 平行的 uid 数组标识行，增删/拖拽时同步维护，编辑时不变。
	const uidSeq = useRef(0)
	const nextUid = () => ++uidSeq.current
	const [rowUids, setRowUids] = useState<number[]>(() => playlists.map(() => nextUid()))
	// playlists 被外部重置（长度变化）时对齐 uid，避免错位
	if (rowUids.length !== playlists.length) {
		setRowUids(prev => playlists.map((_, i) => prev[i] ?? nextUid()))
	}

	const handleAddPlaylist = () => {
		setRowUids(prev => [...prev, nextUid()])
		update({ playlists: [...playlists, { id: '', name: '', server: 'netease' }] })
	}
	const handleRemovePlaylist = (i: number) => {
		setRowUids(prev => prev.filter((_, j) => j !== i))
		update({ playlists: playlists.filter((_, j) => j !== i) })
	}
	const handleReorder = (reordered: PlaylistConfig[]) => {
		setRowUids(reordered.map(pl => rowUids[playlists.indexOf(pl)]))
		update({ playlists: reordered })
	}

	return (
		<div className='space-y-4'>
			<div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]'>
				<div className='text-primary text-sm font-medium'>音乐 API 地址</div>
				<div className='mt-0.5 mb-3 text-xs text-slate-500'>Meting 兼容接口，留空用默认 https://music.kobari.de5.net/api</div>
				<input className={inputCls} value={music.api ?? ''} onChange={e => update({ api: e.target.value })} placeholder='https://music.kobari.de5.net/api' />
			</div>

			<div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]'>
				<div className='flex items-center justify-between gap-3'>
					<div>
						<div className='text-sm font-semibold text-slate-900'>歌单列表</div>
						<div className='mt-0.5 text-[11px] text-slate-400'>按住每行左侧手柄可上下拖拽调整顺序，「全部音乐」为虚拟合并项不可删改</div>
					</div>
					<button
						type='button'
						onClick={handleAddPlaylist}
						className='brand-btn inline-flex shrink-0 items-center gap-1 px-3 py-1.5 text-xs font-medium transition active:scale-95'>
						<Plus className='h-3.5 w-3.5' /> 添加歌单
					</button>
				</div>

				{playlists.length === 0 ? (
					<div className='mt-3 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center'>
						<p className='text-xs text-slate-400'>暂未配置歌单</p>
						<button
							type='button'
							onClick={handleAddPlaylist}
							className='brand-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium transition active:scale-95'>
							<Plus className='h-3.5 w-3.5' />
							添加第一个歌单
						</button>
					</div>
				) : (
					<Reorder.Group axis='y' values={playlists} onReorder={handleReorder} className='mt-3 space-y-2'>
						{playlists.map((pl, i) => (
							<PlaylistRow
								key={rowUids[i]}
								playlist={pl}
								onUpdate={patch => updatePlaylist(i, patch)}
								onRemove={() => handleRemovePlaylist(i)}
							/>
						))}
					</Reorder.Group>
				)}
			</div>
		</div>
	)
}
