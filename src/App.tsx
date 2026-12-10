import { ChangeEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getTemplate, getTemplates, type PostType } from './config/templateConfig';
import { FONT_OPTIONS } from './config/fontOptions';
import { createChatGptPrompt, type PromptRequestType } from './utils/chatgptPrompt';
import { render, type SpecialTextStyle, type TextStyle } from './utils/canvas';
import { applyInstagramPostToForm, fetchInstagramPost, instagramImageProxyUrl, parseInstagramUrl, type InstagramPostData } from './utils/instagram';
import OfficialLineEditor from './OfficialLineEditor';
import FixedPreview from './FixedPreview';
import InstagramStoryEditor from './InstagramStoryEditor';
import { isSharedLibraryAvailable, saveSharedLibraryImage } from './utils/sharedLibrary';
import './chatgpt.css';
import UemuraNewsletterEditor from './UemuraNewsletterEditor';
import ScheduleEditor from './ScheduleEditor';

type Values = { text1: string; text2: string; subtitle: string; tag1: string; tag2: string; label: string; number: string; newsText: string; showNews: boolean };
const initial: Values = { text1: '', text2: '', subtitle: '', tag1: '', tag2: '', label: '', number: '', newsText: '', showNews: true };
const POST_TYPE_OPTIONS: { id: PostType; label: string }[] = [
  { id: 'notice', label: 'お知らせ投稿' }, { id: 'health', label: '健康情報' }, { id: 'roomsRadio', label: 'ROOMsラジオ' }, { id: 'lineRich', label: 'リッチメッセージ' }, { id: 'standFm', label: 'stand fm' }, { id: 'officialLine', label: '公式LINE' },
  { id: 'instagram_story_1', label: 'Instagramに投稿①（予約空き情報）' }, { id: 'instagram_story_2', label: 'Instagramに投稿②（クイズ）' }, { id: 'instagram_story_3', label: 'Instagramに投稿③（ブログ更新）' }, { id: 'instagram_story_4', label: 'Instagramに投稿④（ROOMs投稿）' }, { id: 'uemura_newsletter', label: 'うえむら整体院通信' }, { id: 'schedule', label: '予定表' },
];
const LAST_RADIO_NUMBER_KEY = 'rooms:last-standfm-number';
// A clear is intentionally scoped to the currently selected creation screen.
// The stand fm episode number is the only value that survives a clear; it is
// needed as the starting number for the next stand fm image.
const emptyValues = (postType: PostType | ''): Values => ({
  ...initial,
  number: postType === 'standFm' ? localStorage.getItem(LAST_RADIO_NUMBER_KEY) || '' : '',
});
const defaultStyle = (size: number): TextStyle => ({ size, family: FONT_OPTIONS[0].value, color: '#333333', weight: 700, offsetX: 0, offsetY: 0 });
const defaultTextStyles = (postType: PostType | '') => ({
  text1: defaultStyle(postType === 'health' ? 80 : postType === 'notice' ? 50 : 44),
  text2: defaultStyle(postType === 'notice' ? 68 : 62),
});
type SpecialStyles = { number: SpecialTextStyle; subtitle: SpecialTextStyle; title: SpecialTextStyle; news: SpecialTextStyle };
const specialStyle = (size: number, color: string, family = FONT_OPTIONS[0].value, weight: SpecialTextStyle['weight'] = 700): SpecialTextStyle => ({ size, color, family, weight, offsetX: 0, offsetY: 0 });
const defaultSpecialStyles = (postType: PostType | ''): SpecialStyles => postType === 'standFm'
  ? { number: specialStyle(48, '#111111'), subtitle: { ...specialStyle(28, '#111111', FONT_OPTIONS[1].value, 500), offsetX: -77, offsetY: 14 }, title: { ...specialStyle(24, '#111111', FONT_OPTIONS[1].value, 700), lineColors: ['#111111', '#111111', '#111111'] }, news: specialStyle(52, '#ffffff') }
  : { number: specialStyle(postType === 'roomsRadio' ? 48 : 30, '#000000'), subtitle: specialStyle(40, '#111111'), title: { ...specialStyle(postType === 'roomsRadio' ? 30 : postType === 'lineRich' ? 42 : 48, '#ff3b30', FONT_OPTIONS[0].value, 900), lineColors: ['#ff3b30', '#ff3b30', '#ff3b30'] }, news: specialStyle(52, '#ffffff') };
const dateString = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }).split('-').join('');
const CHATGPT_CHAT_URL = 'https://chatgpt.com/c/6aaa81d5-feb0-83e8-81d2-cd22707f4501';
const WORDPRESS_DRAFT_URL = 'https://member-uemura-seitai.com/wp-admin/edit.php?post_status=draft&post_type=post';
const WORDPRESS_CHROME_URL = 'googlechromes://member-uemura-seitai.com/wp-admin/edit.php?post_status=draft&post_type=post';

const SHOP_NAME_MAX_FONT_SIZE = 16;
const SHOP_NAME_MIN_FONT_SIZE = 13;

// Use the browser's Japanese word segmentation when a name genuinely needs two
// lines. This keeps compounds such as "音楽教室" and "おすすめレシピ" together
// instead of relying on character-count wrapping.
const shopNameParts = (name: string) => {
  const Segmenter = (Intl as typeof Intl & { Segmenter?: new (locale: string, options: { granularity: 'word' }) => { segment: (value: string) => Iterable<{ segment: string }> } }).Segmenter;
  if (!Segmenter) return [name];
  const parts = Array.from(new Segmenter('ja', { granularity: 'word' }).segment(name), ({ segment }) => segment).filter(Boolean);
  return parts.length > 1 ? parts : [name];
};

const splitShopName = (name: string) => {
  const parts = shopNameParts(name);
  if (parts.length < 2) return [name];
  const widths = parts.map((part) => Array.from(part).reduce((total, character) => total + (/[\x00-\x7f]/.test(character) ? 0.55 : 1), 0));
  const half = widths.reduce((total, width) => total + width, 0) / 2;
  let running = 0;
  let splitAt = 1;
  for (let index = 1; index < parts.length; index += 1) {
    running += widths[index - 1];
    if (Math.abs(half - running) <= Math.abs(half - (running + widths[index]))) splitAt = index;
  }
  return [parts.slice(0, splitAt).join(''), parts.slice(splitAt).join('')];
};

function ShopName({ name }: { name: string }) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const [fontSize, setFontSize] = useState(SHOP_NAME_MAX_FONT_SIZE);
  const [twoLines, setTwoLines] = useState(false);

  useLayoutEffect(() => {
    const label = labelRef.current;
    if (!label) return;
    const fit = () => {
      const button = label.parentElement;
      if (!button) return;
      const buttonStyles = window.getComputedStyle(button);
      const availableWidth = button.clientWidth - parseFloat(buttonStyles.paddingLeft) - parseFloat(buttonStyles.paddingRight);
      if (!availableWidth) return;
      const context = document.createElement('canvas').getContext('2d');
      if (!context) return;
      const styles = window.getComputedStyle(label);
      context.font = `${styles.fontWeight} ${SHOP_NAME_MAX_FONT_SIZE}px ${styles.fontFamily}`;
      const naturalWidth = context.measureText(name).width;
      const fittedSize = Math.min(SHOP_NAME_MAX_FONT_SIZE, Math.floor((availableWidth / naturalWidth) * SHOP_NAME_MAX_FONT_SIZE * 10) / 10);
      setFontSize(Math.max(SHOP_NAME_MIN_FONT_SIZE, fittedSize));
      setTwoLines(fittedSize < SHOP_NAME_MIN_FONT_SIZE);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(label.parentElement!);
    return () => observer.disconnect();
  }, [name]);

  const lines = twoLines ? splitShopName(name) : [name];
  return <span ref={labelRef} className={`shop-name${twoLines ? ' shop-name--two-lines' : ''}`} style={{ fontSize: `${fontSize}px` }}>{lines.map((line, index) => <span key={index}>{line}</span>)}</span>;
}

async function makeSafeImage(file: File): Promise<HTMLImageElement> {
  let source: Blob = file;
  if (file.type.includes('heic') || /\.heic$/i.test(file.name)) { const module = await import('heic2any'); source = await module.default({ blob: file, toType: 'image/jpeg', quality: 0.9 }) as Blob; }
  let drawable: CanvasImageSource; let width: number; let height: number; let cleanup = () => {};
  try { const bitmap = await createImageBitmap(source); drawable = bitmap; width = bitmap.width; height = bitmap.height; cleanup = () => bitmap.close(); } catch { const objectUrl = URL.createObjectURL(source); const image = new Image(); image.src = objectUrl; await image.decode(); drawable = image; width = image.naturalWidth; height = image.naturalHeight; cleanup = () => URL.revokeObjectURL(objectUrl); }
  const max = 2400; const scale = Math.min(1, max / Math.max(width, height)); const c = document.createElement('canvas'); c.width = Math.round(width * scale); c.height = Math.round(height * scale); c.getContext('2d')!.drawImage(drawable, 0, 0, c.width, c.height); cleanup();
  const img = new Image(); img.src = c.toDataURL('image/jpeg', 0.92); await img.decode(); return img;
}

export default function App() {
  const [type, setType] = useState<PostType | ''>('');
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [shop, setShop] = useState('');
  const [values, setValues] = useState<Values>(initial); const [text1Style, setText1Style] = useState<TextStyle>(() => defaultTextStyles(type).text1); const [text2Style, setText2Style] = useState<TextStyle>(() => defaultTextStyles(type).text2); const [specialStyles, setSpecialStyles] = useState<SpecialStyles>(() => defaultSpecialStyles(type)); const [verticalOffset, setVerticalOffset] = useState(0); const [imageScale, setImageScale] = useState(1); const [imageOffsetX, setImageOffsetX] = useState(0); const [imageOffsetY, setImageOffsetY] = useState(0); const [upload, setUpload] = useState<HTMLImageElement>(); const [uploadName, setUploadName] = useState(''); const [error, setError] = useState(''); const [advanced, setAdvanced] = useState(false); const [textSettings, setTextSettings] = useState(false); const [ready, setReady] = useState(false); const [generated, setGenerated] = useState(false); const [shareDone, setShareDone] = useState(false); const [sharing, setSharing] = useState(false);
  const [chatOpen, setChatOpen] = useState(false); const [requestType, setRequestType] = useState<PromptRequestType>('post'); const [additionalInstructions, setAdditionalInstructions] = useState(''); const [chatPrompt, setChatPrompt] = useState(''); const [chatStatus, setChatStatus] = useState(''); const [clearMessage, setClearMessage] = useState(''); const [instagramUrl, setInstagramUrl] = useState(''); const [normalizedInstagramUrl, setNormalizedInstagramUrl] = useState(''); const [instagramPost, setInstagramPost] = useState<InstagramPostData>(); const [instagramError, setInstagramError] = useState(''); const [instagramImageWarning, setInstagramImageWarning] = useState(''); const [instagramLoading, setInstagramLoading] = useState(false); const [sharedLibrarySaved, setSharedLibrarySaved] = useState(false); const [sharedLibrarySaving, setSharedLibrarySaving] = useState(false); const [sharedLibraryError, setSharedLibraryError] = useState(''); const [sharedLibraryAvailable, setSharedLibraryAvailable] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null); const fileInputRef = useRef<HTMLInputElement>(null); const template = type && shop ? getTemplate(type, shop) : undefined;
  const isRadioType = type === 'roomsRadio' || type === 'lineRich'; const isSpecialType = isRadioType || type === 'standFm';
  const resetImagePosition = () => { setImageScale(1); setImageOffsetX(0); setImageOffsetY(0); };
  useEffect(() => {
    if (!template || !canvasRef.current) return;
    let active = true;
    const nextCanvas = document.createElement('canvas');
    setReady(false);
    render(nextCanvas, template, { ...values, text1Style, text2Style, specialStyles, verticalOffset, imageScale, imageOffsetX, imageOffsetY, uploaded: upload }).then(() => {
      if (!active || !canvasRef.current) return;
      const preview = canvasRef.current;
      preview.width = nextCanvas.width;
      preview.height = nextCanvas.height;
      preview.getContext('2d')!.drawImage(nextCanvas, 0, 0);
      setReady(true);
    }).catch(() => {
      if (!active) return;
      setReady(false);
      setError('テンプレート画像を読み込めませんでした');
    });
    return () => { active = false; };
  }, [template, values, text1Style, text2Style, specialStyles, verticalOffset, imageScale, imageOffsetX, imageOffsetY, upload]);
  useEffect(() => { setGenerated(false); setShareDone(false); setSharedLibrarySaved(false); setSharedLibrarySaving(false); setSharedLibraryError(''); }, [template, values, upload]);
  useEffect(() => { void isSharedLibraryAvailable().then(setSharedLibraryAvailable); }, []);
  const selectType = (next: PostType) => { if (next === 'officialLine') { setType(next); setShop(''); setError(''); setClearMessage(''); return; } setType(next); resetImagePosition(); const available = getTemplates(next); if (next === 'roomsRadio' || next === 'lineRich' || next === 'standFm') { setShop(available[0].id); setSpecialStyles(defaultSpecialStyles(next)); setValues((current) => ({ ...current, number: next === 'standFm' ? localStorage.getItem(LAST_RADIO_NUMBER_KEY) || '' : '' })); } else { if (!available.some((item) => item.id === shop)) setShop(''); const defaults = defaultTextStyles(next); setText1Style(defaults.text1); setText2Style(defaults.text2); setVerticalOffset(0); } setError(''); setClearMessage(''); };
  const imageSelected = async (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; if (!file) return; setError(''); try { setUpload(await makeSafeImage(file)); setUploadName(file.name); resetImagePosition(); } catch { setError('この画像形式は読み込めません。JPEGまたはPNGでお試しください'); event.target.value = ''; } };
  const updateNumber = (number: string) => { setValues({ ...values, number }); if (type === 'standFm') localStorage.setItem(LAST_RADIO_NUMBER_KEY, number); };
  const loadInstagramPost = async () => { const parsed = parseInstagramUrl(instagramUrl); if ('error' in parsed) { setInstagramPost(undefined); setNormalizedInstagramUrl(''); setInstagramError(parsed.error === 'empty' ? 'Instagram投稿URLを入力してください' : parsed.error === 'not-instagram' ? 'Instagramの投稿URLを入力してください' : 'Instagram投稿URLを正しく読み取れませんでした'); return; } setInstagramLoading(true); setInstagramError(''); setInstagramImageWarning(''); setInstagramPost(undefined); await new Promise<void>((resolve) => window.setTimeout(resolve, 250)); try { const fetched = await fetchInstagramPost(parsed.data); const post = fetched || parsed.data; setInstagramPost(post); setNormalizedInstagramUrl(post.normalizedUrl); if (!fetched) return; const target = applyInstagramPostToForm(post); setInstagramUrl(target.instagramUrl || post.normalizedUrl); if (target.shop && getTemplates('notice').some((item) => item.id === target.shop)) setShop(target.shop); if (target.imageUrl) try { const response = await fetch(instagramImageProxyUrl(target.imageUrl)); if (!response.ok) throw new Error(); const blob = await response.blob(); setUpload(await makeSafeImage(new File([blob], 'instagram-image', { type: blob.type || 'image/jpeg' }))); setUploadName('Instagram投稿画像'); resetImagePosition(); } catch { setInstagramImageWarning('投稿本文は取得できましたが、画像を取得できませんでした。画像は手動で選択してください。'); } } catch (caught) { const code = (caught as Error & { code?: string }).code; setInstagramError(code === 'NOT_FOUND' ? '接続済み加盟店のInstagramからこの投稿を見つけられませんでした。' : code === 'NOT_CONFIGURED' ? 'このInstagramアカウントはまだ自動取得に対応していません。' : 'Instagram投稿の取得に失敗しました。もう一度お試しください。'); } finally { setInstagramLoading(false); } };
  const clearAll = () => {
    if (!window.confirm('現在の入力内容をすべてクリアしますか？')) return;

    // Do not clear `type` or `shop`: this button resets the active work, not
    // the user's place in the prescribed creation flow. Re-applying defaults
    // also removes every styling value retained in React state.
    setValues(emptyValues(type));
    const textDefaults = defaultTextStyles(type);
    setText1Style(textDefaults.text1);
    setText2Style(textDefaults.text2);
    setSpecialStyles(defaultSpecialStyles(type));
    setVerticalOffset(0);
    resetImagePosition();
    setUpload(undefined);
    setUploadName('');
    setError('');
    setAdvanced(false);
    setTextSettings(false);
    setPreviewExpanded(false);
    setReady(false);
    setGenerated(false);
    setShareDone(false);
    setSharing(false);
    setSharedLibrarySaved(false);
    setSharedLibrarySaving(false);
    setSharedLibraryError('');
    setChatOpen(false);
    setRequestType('post');
    setAdditionalInstructions('');
    setChatPrompt('');
    setChatStatus('');
    setInstagramUrl('');
    setNormalizedInstagramUrl('');
    setInstagramPost(undefined);
    setInstagramError('');
    setInstagramImageWarning('');
    setInstagramLoading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setClearMessage(type === 'standFm' ? '入力内容をクリアしました（回数番号は保持しています）' : '入力内容をクリアしました');
  };
  const generate = () => { if (!type) return setError('投稿タイプを選択してください'); if (!shop) return setError('加盟店を選択してください'); if (isSpecialType && !values.number.trim()) return setError('回数番号を入力してください'); if (!(values.text1.trim() || values.text2.trim())) return setError(type === 'notice' ? 'テキスト1またはテキスト2を入力してください' : 'タイトルを入力してください'); if (!ready) return setError('テンプレート画像を読み込めませんでした'); setError(''); setGenerated(true); setShareDone(false); };
  const fileName = () => `ROOMs_${({ notice: 'お知らせ投稿', health: '健康情報', roomsRadio: 'ROOMsラジオ', lineRich: 'LINEリッチメッセージ', standFm: 'standfm', officialLine: '公式LINE', instagram_story_1: 'Instagram投稿1', instagram_story_2: 'Instagram投稿2', instagram_story_3: 'Instagram投稿3', instagram_story_4: 'Instagram投稿4', uemura_newsletter: 'うえむら整体院通信', schedule: '予定表' }[type || 'notice'])}_${template?.shop}_${dateString()}.png`;
  const pngFile = async () => new File([await new Promise<Blob>((resolve) => canvasRef.current!.toBlob((blob) => resolve(blob!), 'image/png'))], fileName(), { type: 'image/png' });
  const download = async () => { const file = await pngFile(); const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); URL.revokeObjectURL(a.href); };
  const saveCurrentImageToSharedLibrary = async () => { if (sharedLibrarySaved || sharedLibrarySaving || !template) return; setSharedLibrarySaving(true); setSharedLibraryError(''); try { const file = await pngFile(); const postType = type === 'roomsRadio' || type === 'standFm' ? 'radio' : type === 'health' ? 'health' : type === 'notice' ? 'notice' : 'other'; await saveSharedLibraryImage({ image: file, title: values.text1 || values.subtitle || template.shop, postType, shopName: template.shop, sourceUrl: normalizedInstagramUrl || undefined }); setSharedLibraryAvailable(true); setSharedLibrarySaved(true); setClearMessage('共有ライブラリに保存しました。'); } catch (caught) { setSharedLibraryAvailable(false); setSharedLibraryError(caught instanceof Error ? caught.message : '共有ライブラリはMacが起動している時のみ利用できます。'); } finally { setSharedLibrarySaving(false); } };
  const share = async () => { setSharing(true); try { const file = await pngFile(); const shareData = { title: 'ROOMs吹田 アイキャッチ画像', files: [file] }; if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) { await navigator.share(shareData); } else { const url = URL.createObjectURL(file); const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.name; anchor.click(); URL.revokeObjectURL(url); } } catch { /* The user may cancel the native share sheet; they can still continue deliberately. */ } finally { setSharing(false); setShareDone(true); } };
  const makeChatPrompt = () => { const textStyleSummary = `テキスト1は${text1Style.weight >= 700 ? '太字' : '標準'}・${text1Style.color}${type === 'notice' ? `、テキスト2は${text2Style.weight >= 700 ? '太字' : '標準'}・${text2Style.color}` : ''}`; setChatPrompt(createChatGptPrompt({ requestType, postType: type as Exclude<PostType, 'instagram_story_1' | 'instagram_story_2' | 'instagram_story_3' | 'instagram_story_4' | 'uemura_newsletter' | 'schedule'> | '', shopId: template?.id || shop, shopName: template?.shop || '', ...values, uploadName, additionalInstructions, textStyleSummary, instagramUrl: normalizedInstagramUrl, instagramCaption: instagramPost?.caption, instagramMediaType: instagramPost?.mediaType })); setChatStatus('プロンプトを作成しました。'); };
  const copyChatPrompt = async () => { if (!chatPrompt) return; try { await navigator.clipboard.writeText(chatPrompt); setChatStatus('プロンプトをコピーしました。'); } catch { const area = document.querySelector<HTMLTextAreaElement>('#chatgpt-prompt'); area?.select(); document.execCommand('copy'); setChatStatus('プロンプトをコピーしました。'); } };
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMobile = isIOS || /Android|Mobile|IEMobile|Opera Mini/i.test(navigator.userAgent);
  const openWordPressDraft = () => { if (!isIOS) { window.location.href = WORDPRESS_DRAFT_URL; return; } let fallbackTimer: number; const cancelFallback = () => { if (document.visibilityState !== 'visible') { window.clearTimeout(fallbackTimer); document.removeEventListener('visibilitychange', cancelFallback); } }; document.addEventListener('visibilitychange', cancelFallback); fallbackTimer = window.setTimeout(() => { document.removeEventListener('visibilitychange', cancelFallback); window.location.href = WORDPRESS_DRAFT_URL; }, 1200); window.location.href = WORDPRESS_CHROME_URL; };
  const needsLabel = template?.type === 'health' && !!template.labelBox;
  const styleControls = (name: string, style: TextStyle, setStyle: (style: TextStyle) => void, maxSize = 100) => <fieldset className="text-style"><legend>{name}</legend><label>文字サイズ <output>{style.size}px</output><input type="range" min="24" max={maxSize} value={style.size} onChange={(e) => setStyle({ ...style, size: Number(e.target.value) })} /></label><label>フォント<select value={style.family} onChange={(e) => setStyle({ ...style, family: e.target.value })}>{FONT_OPTIONS.map((font) => <option value={font.value} key={font.label}>{font.label}</option>)}</select></label><label>文字色<input className="color" type="color" value={style.color} onChange={(e) => setStyle({ ...style, color: e.target.value })} /></label><label>文字の太さ<select value={style.weight} onChange={(e) => setStyle({ ...style, weight: Number(e.target.value) as TextStyle['weight'] })}>{[400, 500, 600, 700, 800, 900].map((weight) => <option value={weight} key={weight}>{weight}</option>)}</select></label><div className="position-controls"><label>左右 <output>{style.offsetX > 0 ? '+' : ''}{style.offsetX}px</output><input type="range" min="-100" max="100" value={style.offsetX} onChange={(e) => setStyle({ ...style, offsetX: Number(e.target.value) })} /></label><label>上下 <output>{style.offsetY > 0 ? '+' : ''}{style.offsetY}px</output><input type="range" min="-100" max="100" value={style.offsetY} onChange={(e) => setStyle({ ...style, offsetY: Number(e.target.value) })} /></label></div></fieldset>;
  const specialStyleControls = (name: string, key: keyof SpecialStyles, min: number, max: number) => { const style = specialStyles[key]; const update = (next: SpecialTextStyle) => setSpecialStyles({ ...specialStyles, [key]: next }); return <fieldset className="text-style"><legend>{name}</legend><label>文字サイズ <output>{style.size}px</output><input type="range" min={min} max={max} value={style.size} onChange={(e) => update({ ...style, size: Number(e.target.value) })} /></label><label>フォント<select value={style.family} onChange={(e) => update({ ...style, family: e.target.value })}>{FONT_OPTIONS.map((font) => <option value={font.value} key={font.label}>{font.label}</option>)}</select></label><label>文字色<input className="color" type="color" value={style.color} onChange={(e) => update({ ...style, color: e.target.value })} /></label><label>文字の太さ<select value={style.weight} onChange={(e) => update({ ...style, weight: Number(e.target.value) as TextStyle['weight'] })}>{[400, 500, 600, 700, 800, 900].map((weight) => <option value={weight} key={weight}>{weight}</option>)}</select></label><div className="position-controls"><label>左右 <output>{style.offsetX > 0 ? '+' : ''}{style.offsetX}px</output><input type="range" min="-100" max="100" value={style.offsetX} onChange={(e) => update({ ...style, offsetX: Number(e.target.value) })} /></label><label>上下 <output>{style.offsetY > 0 ? '+' : ''}{style.offsetY}px</output><input type="range" min="-100" max="100" value={style.offsetY} onChange={(e) => update({ ...style, offsetY: Number(e.target.value) })} /></label></div></fieldset>; };
  const titleStyleControls = () => { const style = specialStyles.title; const update = (next: SpecialTextStyle) => setSpecialStyles({ ...specialStyles, title: next }); const colors = style.lineColors || [style.color, style.color, style.color] as [string, string, string]; return <fieldset className="text-style"><legend>メインタイトル</legend><label>文字サイズ <output>{style.size}px</output><input type="range" min="18" max="140" step="1" value={style.size} onChange={(e) => update({ ...style, size: Number(e.target.value) })} /></label><label>フォント<select value={style.family} onChange={(e) => update({ ...style, family: e.target.value })}>{FONT_OPTIONS.map((font) => <option value={font.value} key={font.label}>{font.label}</option>)}</select></label><label>文字の太さ<select value={style.weight} onChange={(e) => update({ ...style, weight: Number(e.target.value) as TextStyle['weight'] })}>{[400, 500, 600, 700, 800, 900].map((weight) => <option value={weight} key={weight}>{weight}</option>)}</select></label>{['1行目の文字色', '2行目の文字色', '3行目の文字色'].map((label, index) => <label key={label}>{label}<input className="color" type="color" value={colors[index]} onChange={(e) => { const nextColors = [...colors] as [string, string, string]; nextColors[index] = e.target.value; update({ ...style, lineColors: nextColors }); }} /></label>)}<div className="position-controls"><label>左右 <output>{style.offsetX > 0 ? '+' : ''}{style.offsetX}px</output><input type="range" min="-100" max="100" value={style.offsetX} onChange={(e) => update({ ...style, offsetX: Number(e.target.value) })} /></label><label>上下 <output>{style.offsetY > 0 ? '+' : ''}{style.offsetY}px</output><input type="range" min="-100" max="100" value={style.offsetY} onChange={(e) => update({ ...style, offsetY: Number(e.target.value) })} /></label></div></fieldset>; };
  const sharedLibraryStatus = <p className="shared-library-status" role="status">共有ライブラリ：{sharedLibraryAvailable ? '利用可能' : 'Mac起動時のみ利用できます'}</p>;
  if (type === 'officialLine') return <main><header><h1>ROOMs吹田 アイキャッチ作成</h1><p>画像はブラウザ内で処理されます。</p>{sharedLibraryStatus}</header><section className="card"><h2><span>1</span> 投稿タイプ</h2><select className="post-type-select" value={type} onChange={(e) => { const next = e.target.value as PostType | ''; if (next) selectType(next); }}><option value="">投稿タイプを選択してください</option>{POST_TYPE_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></section><OfficialLineEditor resetToken={0} onClear={() => setClearMessage('公式LINEの入力内容を初期値に戻しました。')} />{clearMessage && <p className="clear-status" role="status">{clearMessage}</p>}<footer>共有ライブラリを使う場合だけ、画像は同じWi-Fi内のMacへ保存されます。</footer></main>;
  if (type === 'uemura_newsletter') return <main><header><h1>ROOMs吹田 アイキャッチ作成</h1><p>A4縦 2480 × 3508px の整体院通信を作成します。</p>{sharedLibraryStatus}</header><section className="card"><h2><span>1</span> 投稿タイプ</h2><select className="post-type-select" value={type} onChange={(e) => { const next = e.target.value as PostType | ''; if (next) selectType(next); }}><option value="">投稿タイプを選択してください</option>{POST_TYPE_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></section><UemuraNewsletterEditor /></main>;
  if (type === 'schedule') return <main><header><h1>ROOMs吹田 アイキャッチ作成</h1><p>2000 × 1414px の予定表を作成します。</p>{sharedLibraryStatus}</header><section className="card"><h2><span>1</span> 投稿タイプ</h2><select className="post-type-select" value={type} onChange={(e) => { const next = e.target.value as PostType | ''; if (next) selectType(next); }}><option value="">投稿タイプを選択してください</option>{POST_TYPE_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></section><ScheduleEditor /></main>;
  if (type.startsWith('instagram_story_')) return <main><header><h1>ROOMs吹田 アイキャッチ作成</h1><p>Instagramストーリーズは1080 × 1920pxで作成します。</p>{sharedLibraryStatus}</header><section className="card"><h2><span>1</span> 投稿タイプ</h2><select className="post-type-select" value={type} onChange={(e) => { const next = e.target.value as PostType | ''; if (next) selectType(next); }}><option value="">投稿タイプを選択してください</option>{POST_TYPE_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></section><InstagramStoryEditor type={type as 'instagram_story_1' | 'instagram_story_2' | 'instagram_story_3' | 'instagram_story_4'} onClear={() => setClearMessage('Instagramストーリーズの入力内容を初期値に戻しました。')} /><footer>画像・動画はブラウザ内で処理されます。</footer></main>;
  return <main><header><h1>ROOMs吹田 アイキャッチ作成</h1><p>画像は端末内だけで処理されます。</p></header>
    <section className="card"><h2><span>1</span> 投稿タイプ</h2><select className="post-type-select" value={type} onChange={(e) => { const next = e.target.value as PostType | ''; if (next) selectType(next); }}><option value="">投稿タイプを選択してください</option>{POST_TYPE_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></section>{sharedLibraryStatus}
    {type === 'notice' && <section className="card instagram-import"><h2>Instagram投稿URL</h2><label className="instagram-url-label">Instagram投稿URL<input type="url" inputMode="url" value={instagramUrl} onChange={(e) => { setInstagramUrl(e.target.value); setInstagramError(''); }} placeholder="https://www.instagram.com/p/xxxxxxxx/" /></label><button className="instagram-load" onClick={loadInstagramPost} disabled={instagramLoading}>{instagramLoading ? 'Instagram投稿を読み込んでいます…' : 'Instagram投稿を読み込む'}</button>{instagramError && <p className="instagram-error" role="alert">{instagramError}</p>}{instagramImageWarning && <p className="instagram-error" role="alert">{instagramImageWarning}</p>}{instagramPost && <div className="instagram-result" role="status"><strong>{instagramPost.shopId ? 'Instagram投稿を読み込みました' : 'Instagram投稿URLを確認しました'}</strong>{instagramPost.shopId && <p>加盟店：{getTemplates('notice').find((item) => item.id === instagramPost.shopId)?.shop || instagramPost.shopId}</p>}<p>投稿タイプ：{instagramPost.mediaType === 'reel' || instagramPost.mediaType === 'REELS' ? 'リール' : instagramPost.mediaType === 'CAROUSEL_ALBUM' ? 'カルーセル' : instagramPost.mediaType === 'VIDEO' ? '動画' : '画像'}</p><p>投稿ID：{instagramPost.shortcode}</p>{normalizedInstagramUrl && <p className="instagram-normalized">確認URL：{normalizedInstagramUrl}</p>}{instagramPost.caption && <details className="instagram-caption"><summary>Instagram投稿本文</summary><p>{instagramPost.caption}</p></details>}{instagramPost.caption?.split(/\r?\n/).find(Boolean) && <p>タイトル候補：{instagramPost.caption.split(/\r?\n/).find(Boolean)}</p>}{upload && <><p>使用画像：</p><img className="instagram-image-preview" src={upload.src} alt="Instagram投稿から読み込んだ画像" /></>}<p>{instagramPost.shopId ? 'この内容を使用' : '投稿内容の自動取得機能は現在準備中です。加盟店・タイトル・画像は下の入力欄で確認してください。'}</p>{!import.meta.env.VITE_INSTAGRAM_API_URL && <p className="instagram-api-note">Instagram自動取得機能はまだ設定されていません</p>}</div>}</section>}
    {type && !isSpecialType && <section className="card"><h2><span>2</span> 加盟店</h2><div className="choices shops">{getTemplates(type).map((item) => <button key={item.id} className={shop === item.id ? 'selected' : ''} onClick={() => { setShop(item.id); setError(''); }}><ShopName name={item.shop} /></button>)}</div></section>}
    {isSpecialType && <><section className="card"><h2><span>2</span> 回数番号</h2><input inputMode="numeric" value={values.number} onChange={(e) => updateNumber(e.target.value.replace(/[^0-9]/g, ''))} placeholder="例：340" /></section><section className="card"><h2><span>3</span> 上部小見出し</h2><input value={values.subtitle} onChange={(e) => setValues({ ...values, subtitle: e.target.value })} placeholder="例：《自律神経ダイエット7つのルール⑤》" /></section><section className="card"><h2><span>4</span> メインタイトル</h2><textarea value={values.text1} onChange={(e) => setValues({ ...values, text1: e.target.value })} placeholder="例：呼吸の仕方" rows={3} /></section>{isRadioType && <section className="card"><h2><span>5</span> NEWS帯</h2><label className="toggle"><input type="checkbox" checked={values.showNews} onChange={(e) => setValues({ ...values, showNews: e.target.checked })} /> NEWSを表示する</label>{values.showNews && <input value={values.newsText} onChange={(e) => setValues({ ...values, newsText: e.target.value })} placeholder="例：シルバーウィークも診療します" />}</section>}</>}
    {isSpecialType && <section className="card"><button className="details" onClick={() => setTextSettings(!textSettings)} aria-expanded={textSettings}>文字設定（任意） <b>{textSettings ? '−' : '+'}</b></button>{textSettings && <div className="advanced text-settings">{specialStyleControls(type === 'standFm' ? '回数' : '回数＋ROOMsラジオ', 'number', 24, 72)}{specialStyleControls('上部小見出し', 'subtitle', 20, 72)}{titleStyleControls()}{isRadioType && specialStyleControls('NEWS本文', 'news', 24, 90)}<button className="reset-text-settings" onClick={() => setSpecialStyles(defaultSpecialStyles(type))}>初期設定に戻す</button></div>}</section>}
    {type && !isSpecialType && <><section className="card"><h2><span>3</span> {type === 'health' ? 'タイトル' : 'テキスト1'}</h2><textarea value={values.text1} onChange={(e) => setValues({ ...values, text1: e.target.value })} placeholder={type === 'health' ? '例：高血圧と\n自律神経の関係' : '例：商品ポイント'} rows={3} /></section>{type !== 'health' && <section className="card"><h2><span>4</span> テキスト2</h2><textarea value={values.text2} onChange={(e) => setValues({ ...values, text2: e.target.value })} placeholder={'例：カードが\nできました'} rows={3} /></section>}</>}
    {type && !isSpecialType && <section className="card"><button className="details" onClick={() => setTextSettings(!textSettings)} aria-expanded={textSettings}>文字設定（任意） <b>{textSettings ? '−' : '+'}</b></button>{textSettings && <div className="advanced text-settings">{styleControls(type === 'health' ? 'タイトル' : 'テキスト1', text1Style, setText1Style, type === 'health' ? 110 : 100)}{type === 'notice' && styleControls('テキスト2', text2Style, setText2Style)}<button className="reset-text-settings" onClick={() => { const defaults = defaultTextStyles(type); setText1Style(defaults.text1); setText2Style(defaults.text2); setVerticalOffset(0); resetImagePosition(); }}>初期設定に戻す</button></div>}</section>}
    {type && !isSpecialType && <section className="card"><h2><span>{type === 'health' ? '4' : '5'}</span> 画像</h2><p className="hint">{type === 'health' ? '健康情報では任意です。' : '投稿画像を1枚選択してください。'}</p><label className="upload"><input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={imageSelected} />{type === 'health' ? '画像を選択（任意）' : '画像を選択'}</label>{uploadName && <><p className="file">選択中：{uploadName}</p><label className="image-scale-control">画像サイズ <output>{Math.round(imageScale * 100)}%</output><input type="range" min="60" max="160" step="1" value={Math.round(imageScale * 100)} onChange={(e) => setImageScale(Number(e.target.value) / 100)} /></label><div className="image-position-controls"><label>左右 <output>{imageOffsetX > 0 ? '+' : ''}{imageOffsetX}</output><input type="range" min="-150" max="150" step="1" value={imageOffsetX} onChange={(e) => setImageOffsetX(Number(e.target.value))} /></label><label>上下 <output>{imageOffsetY > 0 ? '+' : ''}{imageOffsetY}</output><input type="range" min="-150" max="150" step="1" value={imageOffsetY} onChange={(e) => setImageOffsetY(Number(e.target.value))} /></label></div><button className="reset-image-scale" onClick={resetImagePosition}>初期位置に戻す</button></>}</section>}
    {type === 'health' && <section className="card"><button className="details" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}>詳細設定（任意） <b>{advanced ? '−' : '+'}</b></button>{advanced && <div className="advanced"><label>サブタイトル<input value={values.subtitle} onChange={(e) => setValues({ ...values, subtitle: e.target.value })} /></label><label>ハッシュタグ1<input value={values.tag1} onChange={(e) => setValues({ ...values, tag1: e.target.value })} /></label><label>ハッシュタグ2<input value={values.tag2} onChange={(e) => setValues({ ...values, tag2: e.target.value })} /></label>{needsLabel && <label>上部ラベル<input value={values.label} onChange={(e) => setValues({ ...values, label: e.target.value })} /></label>}</div>}</section>}
    <section className="card chatgpt-card"><button className="details" onClick={() => setChatOpen(!chatOpen)} aria-expanded={chatOpen}>ChatGPT連携 <b>{chatOpen ? '−' : '+'}</b></button>{chatOpen && <div className="advanced chatgpt-content"><fieldset className="chat-request-type"><legend>依頼タイプ</legend><div className="choices two"><button className={requestType === 'post' ? 'selected' : ''} onClick={() => setRequestType('post')}>投稿文作成用</button><button className={requestType === 'image' ? 'selected' : ''} onClick={() => setRequestType('image')}>画像生成用</button></div></fieldset><label>追加の指示<textarea value={additionalInstructions} onChange={(e) => setAdditionalInstructions(e.target.value)} placeholder="例：短めにまとめてください" rows={3} /></label><button className="chat-generate" onClick={makeChatPrompt}>{requestType === 'post' ? '投稿文作成用プロンプトを作成' : '画像生成用プロンプトを作成'}</button>{chatPrompt && <><label>生成されたプロンプト<textarea id="chatgpt-prompt" value={chatPrompt} readOnly rows={14} /></label><button onClick={copyChatPrompt}>コピー</button></>}<a className="chat-open" href={CHATGPT_CHAT_URL} target="_blank" rel="noopener noreferrer">{requestType === 'post' ? 'chatGPTで投稿文を作成' : 'chatGPTで画像を作成'}</a>{chatStatus && <p className="chat-status" role="status">{chatStatus}</p>}</div>}</section>
    <FixedPreview expanded={previewExpanded} onToggle={() => setPreviewExpanded((current) => !current)}>{template ? <canvas ref={canvasRef} aria-label="完成イメージのプレビュー" /> : <div className="empty">投稿タイプと加盟店を選ぶと表示されます</div>}</FixedPreview>
    {error && <p className="error" role="alert">{error}</p>}{clearMessage && <p className="clear-status" role="status">{clearMessage}</p>}<button className="create" onClick={generate}>画像を作成</button><button className="clear-inputs" onClick={clearAll}>入力内容をすべてクリア</button>{generated && <section className="exports" aria-label="保存と投稿"><h2>完成しました</h2>{isMobile ? <><button className="photo-save" onClick={share} disabled={sharing}>{sharing ? '共有画面を開いています…' : 'カメラロールに保存'}</button><p className="save-guide">共有画面で「画像を保存」を選んでください。</p><button className="photo-save" onClick={download}>ファイルに保存</button></> : <button className="photo-save" onClick={download}>ファイルに保存</button>}<button className="shared-library-save" onClick={() => void saveCurrentImageToSharedLibrary()} disabled={sharedLibrarySaved || sharedLibrarySaving}>{sharedLibrarySaved ? '共有ライブラリに保存済み' : sharedLibrarySaving ? '共有ライブラリに保存しています…' : '共有ライブラリに保存'}</button>{sharedLibraryError && <p className="shared-library-error" role="alert">{sharedLibraryError}</p>}<button className="wordpress" onClick={openWordPressDraft}>WordPressに投稿</button></section>}
    <footer>画像はブラウザ内で処理され、外部サーバーには送信されません。</footer>
  </main>;
}
