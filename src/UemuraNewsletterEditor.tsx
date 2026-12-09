import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import FixedPreview from './FixedPreview';
import StoryImagePicker from './StoryImagePicker';
import { FONT_OPTIONS } from './config/fontOptions';
import type { TextStyle } from './utils/canvas';
import './uemura-newsletter.css';

type Key = 'noticeTitle'|'noticeBody'|'blogName'|'blogIntro'|'exerciseDate'|'exerciseTime'|'exerciseTheme'|'exerciseNote'|'campaignName'|'campaignBody'|'campaignEmphasis'|'roomsBody'|'roomsGuide';
type StyleKey = Key|'month';
type ImageKey = 'notice'|'blog'|'qr'|'exercise'|'campaign'|'rooms';
type Picture = { src: string; label: string; scale: number; x: number; y: number };
const textDefaults: Record<Key,string> = { noticeTitle:'',noticeBody:'',blogName:'',blogIntro:'',exerciseDate:'',exerciseTime:'',exerciseTheme:'',exerciseNote:'',campaignName:'',campaignBody:'',campaignEmphasis:'',roomsBody:'',roomsGuide:'' };
const pictureDefaults: Record<ImageKey,Picture> = { notice:{src:'',label:'',scale:1,x:0,y:-6},blog:{src:'',label:'',scale:0.94,x:-74,y:-24},qr:{src:'',label:'',scale:1.16,x:-5,y:0},exercise:{src:'',label:'',scale:1,x:0,y:5},campaign:{src:'',label:'',scale:1.08,x:0,y:0},rooms:{src:'',label:'',scale:1,x:0,y:0} };
const keys = Object.keys(textDefaults) as Key[];
const baseStyle = (size:number,color='#3e403b',weight:TextStyle['weight']=700):TextStyle=>({size,family:FONT_OPTIONS[0].value,color,weight,offsetX:0,offsetY:0});
const styleDefaults = ():Record<StyleKey,TextStyle> => ({
 month:{...baseStyle(76,'#ffffff',900),offsetY:0},
 noticeTitle:baseStyle(70,'#254e3b'),noticeBody:baseStyle(50),
 blogName:{...baseStyle(70,'#254e3b'),offsetY:20},blogIntro:{...baseStyle(50),offsetY:21},
 exerciseDate:baseStyle(78,'#254e3b'),exerciseTime:{...baseStyle(37),offsetX:-40,offsetY:20},exerciseTheme:baseStyle(65),exerciseNote:{...baseStyle(56,'#2f6b8a'),offsetY:-8},
 campaignName:{...baseStyle(70,'#254e3b'),offsetX:121},campaignBody:{...baseStyle(46),offsetX:30,offsetY:119},campaignEmphasis:{...baseStyle(59,'#a94f1f'),offsetX:73,offsetY:66},
 roomsBody:{...baseStyle(70),offsetX:6,offsetY:8},roomsGuide:{...baseStyle(50,'#254e3b'),offsetX:10,offsetY:74},
 });
const sections = [
 {title:'今月のお知らせ',fields:[['noticeTitle','タイトル'],['noticeBody','本文']],image:'notice' as const},
 {title:'今月のおすすめブログ',fields:[['blogName','ブログタイトル'],['blogIntro','紹介文']],image:'blog' as const},
 {title:'自律神経体操講座',fields:[['exerciseDate','日付'],['exerciseTime','時間'],['exerciseTheme','テーマ'],['exerciseNote','補足文']],image:'exercise' as const},
 {title:'今月のキャンペーン',fields:[['campaignName','キャンペーン名'],['campaignBody','説明文'],['campaignEmphasis','強調文']],image:'campaign' as const},
 {title:'ROOMsアプリ',fields:[['roomsBody','説明文'],['roomsGuide','登録案内文']],image:'rooms' as const},
] as const;
const templateUrl = `${import.meta.env.BASE_URL}templates/uemura-newsletter/uemura-newsletter-template.png`;
const SCALE = 2480 / 1055;
const loadImage=(src:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src});
const readFile=async(file:File)=>{const url=URL.createObjectURL(file);try{return await loadImage(url)}finally{URL.revokeObjectURL(url)}};
function wrap(ctx:CanvasRenderingContext2D,text:string,width:number){const lines:string[]=[];for(const para of text.split('\n')){let line='';for(const ch of para){if(line&&ctx.measureText(line+ch).width>width){lines.push(line);line=ch}else line+=ch}lines.push(line)}return lines}
function drawStyled(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,width:number,style:TextStyle){if(!text)return;ctx.font=`${style.weight} ${style.size/SCALE}px ${style.family}`;ctx.fillStyle=style.color;ctx.textAlign='left';ctx.textBaseline='top';wrap(ctx,text,width).forEach((line,i)=>ctx.fillText(line,x+style.offsetX/SCALE,y+style.offsetY/SCALE+i*(style.size*1.42)/SCALE,width))}
function drawImage(ctx:CanvasRenderingContext2D,picture:Picture,im:HTMLImageElement|undefined,x:number,y:number,w:number,h:number){if(!picture.src||!im?.naturalWidth)return;ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,12);ctx.clip();const fit=Math.min(w/im.naturalWidth,h/im.naturalHeight)*picture.scale;const iw=im.naturalWidth*fit,ih=im.naturalHeight*fit;ctx.drawImage(im,x+(w-iw)/2+picture.x/SCALE,y+(h-ih)/2+picture.y/SCALE,iw,ih);ctx.restore()}

export default function UemuraNewsletterEditor(){
 const [values,setValues]=useState<Record<Key,string>>(textDefaults),[styles,setStyles]=useState<Record<StyleKey,TextStyle>>(styleDefaults),[pictures,setPictures]=useState<Record<ImageKey,Picture>>(pictureDefaults),[month,setMonth]=useState('12');
 const [open,setOpen]=useState<Record<string,boolean>>({}),[styleOpen,setStyleOpen]=useState<StyleKey|''>(''),[picker,setPicker]=useState<ImageKey|''>(''),[preview,setPreview]=useState(true),[created,setCreated]=useState(false),[error,setError]=useState('');
 const canvasRef=useRef<HTMLCanvasElement>(null);const refs=useRef<Record<ImageKey,HTMLInputElement|null>>({notice:null,blog:null,qr:null,exercise:null,campaign:null,rooms:null});
 const setValue=(key:Key,value:string)=>setValues(v=>({...v,[key]:value}));
 const draw=async()=>{const canvas=canvasRef.current;if(!canvas)return;const [background,...loadedPictures]=await Promise.all([loadImage(templateUrl),...(Object.keys(pictures) as ImageKey[]).map(async key=>pictures[key].src?loadImage(pictures[key].src).catch(()=>undefined):undefined)]);canvas.width=2480;canvas.height=3508;const ctx=canvas.getContext('2d')!;ctx.drawImage(background,0,0,2480,3508);ctx.save();ctx.scale(SCALE,SCALE);const images=Object.fromEntries((Object.keys(pictures) as ImageKey[]).map((key,index)=>[key,loadedPictures[index]])) as Partial<Record<ImageKey,HTMLImageElement>>;
 // Variable content is drawn over the fixed artwork in the specified stacking order.
 ctx.font=`${styles.month.weight} ${styles.month.size/SCALE}px ${styles.month.family}`;ctx.fillStyle=styles.month.color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(`${month}月号`,938+styles.month.offsetX/SCALE,111+styles.month.offsetY/SCALE);
 drawStyled(ctx,values.noticeTitle,70,322,650,styles.noticeTitle);drawStyled(ctx,values.noticeBody,70,374,650,styles.noticeBody);
 drawImage(ctx,pictures.notice,images.notice,760,353,235,132);
 drawStyled(ctx,values.blogName,70,735,565,styles.blogName);drawStyled(ctx,values.blogIntro,70,785,565,styles.blogIntro);
 drawImage(ctx,pictures.blog,images.blog,662,721,192,108);drawImage(ctx,pictures.qr,images.qr,870,721,132,132);
 drawStyled(ctx,values.exerciseDate,32,1046,185,styles.exerciseDate);drawStyled(ctx,values.exerciseTime,222,1048,132,styles.exerciseTime);drawStyled(ctx,values.exerciseTheme,34,1102,316,styles.exerciseTheme);drawStyled(ctx,values.exerciseNote,34,1164,316,styles.exerciseNote);
 drawImage(ctx,pictures.exercise,images.exercise,34,1235,318,165);
 drawStyled(ctx,values.campaignName,397,1046,286,styles.campaignName);drawStyled(ctx,values.campaignBody,397,1103,286,styles.campaignBody);drawStyled(ctx,values.campaignEmphasis,397,1193,286,styles.campaignEmphasis);
 drawImage(ctx,pictures.campaign,images.campaign,397,1260,286,140);
 drawStyled(ctx,values.roomsBody,735,1046,296,styles.roomsBody);drawStyled(ctx,values.roomsGuide,735,1120,296,styles.roomsGuide);drawImage(ctx,pictures.rooms,images.rooms,735,1210,296,166);
 ctx.restore();};
 useEffect(()=>{void draw().catch(()=>setError('背景テンプレートを読み込めませんでした'))},[values,styles,pictures,month]);
 const imageChange=async(key:ImageKey,e:ChangeEvent<HTMLInputElement>)=>{const file=e.target.files?.[0];if(!file)return;try{await readFile(file);const reader=new FileReader();reader.onload=()=>setPictures(p=>({...p,[key]:{...p[key],src:String(reader.result),label:file.name}}));reader.readAsDataURL(file)}catch{setError('この画像を読み込めませんでした')}};
 const setPicture=(key:ImageKey,src:string,label:string)=>setPictures(p=>({...p,[key]:{...p[key],src,label}}));
 const resetPic=(key:ImageKey)=>setPictures(p=>({...p,[key]:pictureDefaults[key]}));
 const resetText=(key:StyleKey)=>setStyles(s=>({...s,[key]:styleDefaults()[key]}));
 const clearAll=()=>{setValues(textDefaults);setStyles(styleDefaults());setPictures(pictureDefaults);setMonth('12');setStyleOpen('');setCreated(false);setError('');Object.values(refs.current).forEach(input=>{if(input)input.value=''})};
 const styleControls=(key:StyleKey)=><div className="newsletter-style"><label>文字サイズ <output>{styles[key].size}px</output><input type="range" min="18" max="150" value={styles[key].size} onChange={e=>setStyles(s=>({...s,[key]:{...s[key],size:+e.target.value}}))}/></label><label>フォント<select value={styles[key].family} onChange={e=>setStyles(s=>({...s,[key]:{...s[key],family:e.target.value}}))}>{FONT_OPTIONS.map(f=><option key={f.value} value={f.value}>{f.label}</option>)}</select></label><label>太さ<select value={styles[key].weight} onChange={e=>setStyles(s=>({...s,[key]:{...s[key],weight:+e.target.value as TextStyle['weight']}}))}>{[400,500,600,700,800,900].map(w=><option key={w} value={w}>{w>=700?'太字':'標準'} ({w})</option>)}</select></label><label>文字色<input className="color" type="color" value={styles[key].color} onChange={e=>setStyles(s=>({...s,[key]:{...s[key],color:e.target.value}}))}/></label>{(['offsetX','offsetY'] as const).map(axis=><label key={axis}>{axis==='offsetX'?'左右':'上下'} <output>{styles[key][axis]}px</output><input type="range" min="-300" max="300" value={styles[key][axis]} onChange={e=>setStyles(s=>({...s,[key]:{...s[key],[axis]:+e.target.value}}))}/></label>)}<button onClick={()=>resetText(key)}>初期設定に戻す</button></div>;
 const pictureControls=(key:ImageKey)=><div className="newsletter-picture"><div className="newsletter-picture-actions"><button onClick={()=>setPicker(key)}>共有ライブラリ／この端末</button><button onClick={()=>refs.current[key]?.click()}>画像をアップロード</button><input ref={el=>{refs.current[key]=el}} hidden type="file" accept="image/*" onChange={e=>void imageChange(key,e)}/></div>{pictures[key].label&&<p>選択中：{pictures[key].label}</p>}<label>画像サイズ <output>{Math.round(pictures[key].scale*100)}%</output><input type="range" min="30" max="200" value={Math.round(pictures[key].scale*100)} onChange={e=>setPictures(p=>({...p,[key]:{...p[key],scale:+e.target.value/100}}))}/></label>{(['x','y'] as const).map(axis=><label key={axis}>{axis==='x'?'左右':'上下'} <output>{pictures[key][axis]}px</output><input type="range" min="-300" max="300" value={pictures[key][axis]} onChange={e=>setPictures(p=>({...p,[key]:{...p[key],[axis]:+e.target.value}}))}/></label>)}<button onClick={()=>resetPic(key)}>初期設定に戻す</button></div>;
 const download=()=>{const a=document.createElement('a');a.href=canvasRef.current!.toDataURL('image/png');a.download=`うえむら整体院通信_${month}月.png`;a.click()};
 return <div className="newsletter-editor"><section className="card"><h2>チラシ設定</h2><label>月<select value={month} onChange={e=>setMonth(e.target.value)}>{Array.from({length:12},(_,i)=><option value={i+1} key={i}>{i+1}月</option>)}</select></label><button className="details" onClick={()=>setStyleOpen(styleOpen==='month'?'':'month')} aria-expanded={styleOpen==='month'}>月号の文字設定 <b>{styleOpen==='month'?'−':'+'}</b></button>{styleOpen==='month'&&styleControls('month')}</section>
 {sections.map(section=><section className="card newsletter-section" key={section.title}><button className="details" onClick={()=>setOpen(o=>({...o,[section.title]:!o[section.title]}))} aria-expanded={!!open[section.title]}>{section.title}<b>{open[section.title]?'−':'+'}</b></button>{open[section.title]&&<div className="advanced">{section.fields.map(([key,label])=>{const k=key as Key;return <div className="newsletter-field" key={key}><label>{label}<textarea rows={key.toLowerCase().includes('body')||key.toLowerCase().includes('intro')||key.toLowerCase().includes('note')?4:2} value={values[k]} onChange={e=>setValue(k,e.target.value)}/></label><button className="details" onClick={()=>setStyleOpen(styleOpen===k?'':k)} aria-expanded={styleOpen===k}>文字設定（{label}）<b>{styleOpen===k?'−':'+'}</b></button>{styleOpen===k&&styleControls(k)}</div>})}{pictureControls(section.image)}{section.title==='今月のおすすめブログ'&&<div className="newsletter-field"><strong>ブログQRコード</strong>{pictureControls('qr')}</div>}</div>}</section>)}
 <FixedPreview label="整体院通信プレビュー" expanded={preview} onToggle={()=>setPreview(v=>!v)}><canvas ref={canvasRef} aria-label="A4縦チラシプレビュー"/></FixedPreview>
 {error&&<p className="error">{error}</p>}<button className="create" onClick={()=>{setError('');setCreated(true)}}>チラシを作成</button><button className="clear-inputs" onClick={clearAll}>入力内容をすべてクリア</button>{created&&<section className="exports"><h2>チラシを作成しました</h2><button className="photo-save" onClick={download}>画像を保存（PNG）</button><button className="photo-save" onClick={download}>ファイルに保存</button></section>}{picker&&<StoryImagePicker onClose={()=>setPicker('')} onPick={(src,label)=>{setPicture(picker,src,label);setPicker('')}}/>}</div>
}
