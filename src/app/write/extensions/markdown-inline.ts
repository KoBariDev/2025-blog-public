import { InputRule, type Editor } from '@tiptap/core'
import type { MarkType, NodeType } from '@tiptap/pm/model'
import type { TextSelection } from '@tiptap/pm/state'

/**
 * 行内 Markdown 语法(链接 / 图片)的即时转换。
 *
 * 内置规则的限制:
 * - Link 默认不开 markdownLinks,逐字输入 [文字](url) 不转换(在 editor.tsx 里开启,
 *   其正则没有前缀限制,中文紧邻如「上游项目[sandphoto](http://demo.com)什么」可转)。
 * - Image 内置输入规则要求语法前是行首或空格,中文紧邻「如图![](url)」不触发,
 *   这里自定义一条去掉前缀限制的规则。
 * - 输入规则只响应键盘输入,分段粘贴(先粘 [文字]( 再粘 url))凑齐后不会回头解析,
 *   由 convertPastedMarkdown 在粘贴后兜底检查。
 * - 先打 ![]() / [文字]() 再往括号里粘 URL 时,URL 会被 paste 规则 autolink 成蓝色链接,
 *   且闭合括号在光标之后、光标前文本凑不齐语法;由 pasteIntoMarkdownParens
 *   拦截这种粘贴,纯文本插入(不 autolink)后立即转换。
 */

// url 允许一层平衡括号;可选引号标题
const URL_PART = String.raw`((?:[^\s()]|\([^\s()]*\))+)(?:\s+["']([^"'\n]+)["'])?`
const IMAGE_PATTERN = new RegExp(String.raw`!\[([^\]\n]*)\]\(${URL_PART}\)`, 'g')
const LINK_PATTERN = new RegExp(String.raw`\[([^\[\]\n]*)\]\(${URL_PART}\)`, 'g')
const IMAGE_TRAILING = new RegExp(String.raw`!\[([^\]\n]*)\]\(${URL_PART}\)$`)
// 内置 markdownLinks 规则要求链接文字非空,[](url) 逐字输入不转换,这里补一条只管空文字的
const EMPTY_LINK_TRAILING = new RegExp(String.raw`\[\s*\]\(${URL_PART}\)$`)

/** 只放行常见安全协议与相对路径,挡 javascript: 等 */
function isSafeUrl(url: string) {
	if (/^(https?:|mailto:|tel:|local-image:)/i.test(url)) return true
	// 无协议的相对路径 / 锚点 / 站内路径
	return !/^[a-z][a-z0-9+.-]*:/i.test(url)
}

function isEscaped(text: string, index: number) {
	let backslashes = 0
	for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) backslashes++
	return backslashes % 2 === 1
}

/** 图片输入规则:去掉内置规则的行首/空格前缀限制,中文紧邻也能转 */
export function imageInputRule(type: NodeType) {
	return new InputRule({
		find: IMAGE_TRAILING,
		handler: ({ state, range, match }) => {
			const [, alt, src, title] = match
			if (!isSafeUrl(src)) return null
			state.tr.replaceWith(range.from, range.to, type.create({ src, alt: alt.trim() || null, title: title || null }))
		}
	})
}

/** 空链接文字输入规则:[](url) 用 URL 本身作链接文字;图片 ![](url) 不归它管 */
export function emptyLinkInputRule(type: MarkType) {
	return new InputRule({
		find: EMPTY_LINK_TRAILING,
		handler: ({ state, range, match }) => {
			const [, url, title] = match
			if (!isSafeUrl(url)) return null
			// 前面是 ! 的是图片语法,交给图片规则
			if (range.from > 0 && state.doc.textBetween(range.from - 1, range.from) === '!') return null
			const tr = state.tr.replaceWith(range.from, range.to, state.schema.text(url, [type.create({ href: url, title: title || null })]))
			tr.removeStoredMark(type)
			tr.setMeta('preventAutolink', true)
		}
	})
}

interface InlineMatch {
	kind: 'image' | 'link'
	/** 在段落文本中的起止偏移 */
	start: number
	end: number
	text: string
	url: string
	title: string | null
}

function findInlineMatches(text: string): InlineMatch[] {
	const matches: InlineMatch[] = []
	for (const m of text.matchAll(IMAGE_PATTERN)) {
		if (isEscaped(text, m.index) || !isSafeUrl(m[2])) continue
		matches.push({ kind: 'image', start: m.index, end: m.index + m[0].length, text: m[1], url: m[2], title: m[3] ?? null })
	}
	for (const m of text.matchAll(LINK_PATTERN)) {
		// 图片语法里的 [..](..) 已按图片处理,不要再当链接
		if (text[m.index - 1] === '!' || isEscaped(text, m.index) || !isSafeUrl(m[2])) continue
		matches.push({ kind: 'link', start: m.index, end: m.index + m[0].length, text: m[1], url: m[2], title: m[3] ?? null })
	}
	return matches.sort((a, b) => a.start - b.start)
}

/**
 * 分段粘贴兜底:粘贴完成后,检查光标所在段落里被这次粘贴「凑齐」的
 * 链接 / 图片语法(与粘贴区间有重叠),逐个转换成对应节点/标记。
 * 扫整段文本而非只扫光标前:往 ![]() 括号里粘 URL 时闭合括号在光标之后。
 * pasteFrom 是粘贴发生前的光标位置。
 */
export function convertPastedMarkdown(editor: Editor, pasteFrom: number) {
	const { state } = editor
	const { $cursor } = state.selection as TextSelection
	if (!$cursor || $cursor.parent.type.spec.code) return

	const parentStart = $cursor.start()
	// 叶子节点用单字符占位,保证文本偏移与文档位置一一对应
	const text = $cursor.parent.textBetween(0, $cursor.parent.content.size, undefined, '￼')
	// 只转换被这次粘贴凑齐的语法,段落里原有的原文不动
	const pasteStart = Math.max(0, pasteFrom - parentStart)
	const pasteEnd = $cursor.parentOffset
	const codeType = state.schema.marks.code
	const matches = findInlineMatches(text).filter(m => {
		if (m.end <= pasteStart || m.start >= pasteEnd) return false
		// 行内代码里的语法不转换
		return !codeType || !state.doc.rangeHasMark(parentStart + m.start, parentStart + m.end, codeType)
	})
	if (matches.length === 0) return

	const tr = state.tr
	// 粘贴的 URL 可能已被 paste 规则 autolink,且标记范围越过语法尾巴
	// (如粘 http://demo.com)什么 时标记盖住「什么」),转换后尾巴会残留蓝链,先清掉
	const linkType = state.schema.marks.link
	if (linkType) {
		for (const match of matches) {
			state.doc.nodesBetween(parentStart + match.start, parentStart + pasteEnd, (node, pos) => {
				if (!node.isText) return
				const mark = node.marks.find(m => m.type === linkType && String(m.attrs.href ?? '').includes(match.url))
				const nodeEnd = pos + node.nodeSize
				if (mark && nodeEnd > parentStart + match.end) {
					tr.removeMark(Math.max(pos, parentStart + match.end), nodeEnd, mark)
				}
			})
		}
	}
	// 从后往前转换,靠前匹配的文档位置不受影响
	for (const match of matches.reverse()) {
		const from = parentStart + match.start
		const to = parentStart + match.end
		if (match.kind === 'image') {
			const imageType = state.schema.nodes.image
			if (!imageType) continue
			tr.replaceWith(from, to, imageType.create({ src: match.url, alt: match.text.trim() || null, title: match.title }))
		} else {
			if (!linkType) continue
			// 空链接文字 [](url):用 URL 本身作链接文字
			tr.replaceWith(from, to, state.schema.text(match.text.trim() ? match.text : match.url, [linkType.create({ href: match.url, title: match.title })]))
			tr.removeStoredMark(linkType)
			tr.setMeta('preventAutolink', true)
		}
	}
	if (tr.steps.length > 0) {
		tr.setMeta('preventAutolink', true)
		editor.view.dispatch(tr)
	}
}

/**
 * 光标在 ![]() / [文字]() 的括号内(或括号内已有部分 URL)时粘贴:
 * 纯文本插入并禁止 autolink,随后立即转换凑齐的图片/链接。
 * 处理了返回 true,调用方应 preventDefault;不适用返回 false 走正常粘贴。
 */
export function pasteIntoMarkdownParens(editor: Editor, text: string): boolean {
	const url = text.trim()
	if (!url || /\s/.test(url)) return false

	const { state } = editor
	const { $from, $to } = state.selection
	if ($from.parent !== $to.parent || $from.parent.type.spec.code) return false

	const parentText = $from.parent.textBetween(0, $from.parent.content.size, undefined, '￼')
	const before = parentText.slice(0, $from.parentOffset)
	// 光标前以 ]( 或 ](部分URL 结尾即可:闭合括号可能还没打
	// (先打 [文字]( 再粘 URL、最后补 ) 的顺序),此时也不能让 URL 被 autolink,
	// 纯文本插入后等用户打 ) 时由输入规则干净转换
	const open = /!?\[[^\]\n]*\]\([^)\s\n]*$/.exec(before)
	if (!open) return false
	const codeType = state.schema.marks.code
	if (codeType && ($from.nodeBefore?.marks.some(m => m.type === codeType) || $to.nodeAfter?.marks.some(m => m.type === codeType))) return false

	const pasteFrom = $from.pos
	const tr = state.tr.insertText(url, $from.pos, $to.pos)
	// 语法区间内若已有 autolink 标记(部分 URL 先被链接化),一并清掉,
	// 插入的 URL 也不能继承光标处的链接标记
	const linkType = state.schema.marks.link
	if (linkType) {
		tr.removeMark($from.start() + open.index, $from.pos + url.length, linkType)
		tr.removeStoredMark(linkType)
	}
	tr.setMeta('preventAutolink', true)
	editor.view.dispatch(tr)
	convertPastedMarkdown(editor, pasteFrom)
	return true
}
