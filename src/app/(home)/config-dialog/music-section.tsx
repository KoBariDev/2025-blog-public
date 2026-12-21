import type { SiteContent } from '@/stores/config-store'
import { Plus, Trash2 } from 'lucide-react'

interface MusicSectionProps {
	formData: SiteContent
	setFormData: React.Dispatch<React.SetStateAction<SiteContent>>
}

const inputCls =
	'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-primary outline-none transition focus:border-sky-300'

export function MusicSection({ formData, setFormData }: MusicSectionProps) {
	const music = formData.music ?? { api: '', playlists: [] }
	const playlists = music.playlists ?? []

	const update = (patch: Partial<typeof music>) => setFormData({ ...formData, music: { ...music, ...patch } })
	const updatePlaylist = (i: number, patch: Partial<{ id: string; name: string; server: 'netease' | 'tencent' }>) =>
		update({ playlists: playlists.map((p, j) => (j === i ? { ...p, ...patch } : p)) })

	return (
		<div className='space-y-4'>
			<div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]'>
				<div className='text-primary text-sm font-medium'>音乐 API 地址</div>
				<div className='mt-0.5 mb-3 text-xs text-slate-500'>Meting 兼容接口，留空用默认 https://music.kobari.de5.net/api</div>
				<input className={inputCls} value={music.api ?? ''} onChange={e => update({ api: e.target.value })} placeholder='https://music.kobari.de5.net/api' />
			</div>

			<div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]'>
				<div className='flex items-center justify-between'>
					<div>
						<div className='text-primary text-sm font-medium'>歌单列表</div>
						<div className='mt-0.5 text-xs text-slate-500'>「全部音乐」为所有歌单合并的虚拟项，不可删改</div>
					</div>
					<button
						onClick={() => update({ playlists: [...playlists, { id: '', name: '', server: 'netease' }] })}
						className='flex items-center gap-1 rounded-full bg-sky-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-600 active:scale-95'>
						<Plus className='h-3.5 w-3.5' /> 添加歌单
					</button>
				</div>
				<div className='mt-3 space-y-2'>
					{playlists.map((pl, i) => (
						<div key={i} className='flex items-center gap-2'>
							<input className={inputCls} value={pl.name} onChange={e => updatePlaylist(i, { name: e.target.value })} placeholder='歌单名称' />
							<input className={inputCls} value={pl.id} onChange={e => updatePlaylist(i, { id: e.target.value.trim() })} placeholder='歌单 ID' />
							<select
								className='shrink-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm text-primary outline-none'
								value={pl.server ?? 'netease'}
								onChange={e => updatePlaylist(i, { server: e.target.value as 'netease' | 'tencent' })}
								aria-label='音乐来源'>
								<option value='netease'>网易云</option>
								<option value='tencent'>QQ音乐</option>
							</select>
							<button
								onClick={() => update({ playlists: playlists.filter((_, j) => j !== i) })}
								className='shrink-0 rounded-full p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-500 active:scale-95'
								aria-label='删除歌单'>
								<Trash2 className='h-4 w-4' />
							</button>
						</div>
					))}
					{playlists.length === 0 && <div className='py-4 text-center text-xs text-slate-400'>暂无歌单，点「添加歌单」新增</div>}
				</div>
			</div>
		</div>
	)
}
