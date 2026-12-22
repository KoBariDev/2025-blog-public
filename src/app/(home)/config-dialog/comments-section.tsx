'use client'

import type { SiteContent } from '@/stores/config-store'
import { Switch } from '@/components/ui'

interface CommentsSectionProps {
	formData: SiteContent
	setFormData: React.Dispatch<React.SetStateAction<SiteContent>>
}

type CommentsConfig = { enabled: boolean; repo: string; repoId: string; category: string; categoryId: string }

const EMPTY_COMMENTS: CommentsConfig = { enabled: false, repo: '', repoId: '', category: '', categoryId: '' }

const inputCls =
	'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-primary outline-none transition focus:border-sky-300'

const FIELDS: Array<{ key: 'repo' | 'repoId' | 'category' | 'categoryId'; label: string; desc: string; placeholder: string }> = [
	{ key: 'repo', label: '仓库', desc: '存放评论 Discussions 的公开仓库', placeholder: 'owner/repo' },
	{ key: 'repoId', label: '仓库 ID', desc: '在 giscus.app 配置页生成', placeholder: 'R_kgDO…' },
	{ key: 'category', label: '分类', desc: 'Discussions 分类名，建议用 Announcements 或 General', placeholder: 'General' },
	{ key: 'categoryId', label: '分类 ID', desc: '在 giscus.app 配置页生成', placeholder: 'DIC_kwDO…' }
]

export function CommentsSection({ formData, setFormData }: CommentsSectionProps) {
	const comments: CommentsConfig = { ...EMPTY_COMMENTS, ...(formData.comments ?? {}) }
	const incomplete = comments.enabled && FIELDS.some(f => !comments[f.key].trim())

	const update = (patch: Partial<CommentsConfig>) =>
		setFormData(prev => ({ ...prev, comments: { ...EMPTY_COMMENTS, ...(prev.comments ?? {}), ...patch } }))

	return (
		<div className='space-y-4'>
			<div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]'>
				<div className='flex items-center justify-between gap-4'>
					<div className='min-w-0'>
						<div className='text-primary text-sm font-medium'>文章评论</div>
						<div className='mt-0.5 text-xs text-slate-500'>文章页底部显示 Giscus 评论区（GitHub 登录）</div>
					</div>
					<Switch checked={comments.enabled} onChange={checked => update({ enabled: checked })} size='sm' ariaLabel='文章评论' />
				</div>
				<div className='mt-3 text-xs leading-relaxed text-slate-500'>
					使用前需在仓库开启 Discussions 并安装 giscus GitHub App，再到 giscus.app 生成下面四项填入；未填完整时评论区不显示。
				</div>
				{incomplete && <div className='mt-2 text-xs font-medium text-amber-600'>配置未填完整，评论区暂不显示</div>}
			</div>

			<div className='space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]'>
				{FIELDS.map(field => (
					<div key={field.key}>
						<div className='text-primary text-sm font-medium'>{field.label}</div>
						<div className='mt-0.5 mb-2 text-xs text-slate-500'>{field.desc}</div>
						<input
							className={inputCls}
							value={comments[field.key]}
							onChange={e => update({ [field.key]: e.target.value })}
							placeholder={field.placeholder}
						/>
					</div>
				))}
			</div>
		</div>
	)
}
