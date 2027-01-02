import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AdminError, adminRequest } from './api'
import { actorDocument, inventoryDocument, allocate, blank, brewables, defaults, differences, index, key, kinds, mentioned, name, previewable, readable, reason as why, references, rename, summaries, title,
  type Item, type Kind, type Loaded, type Preview, type Setup, type Work } from './model'
import { Fields, Pick as Selector, Placement } from './Fields'
import { refreshCardCatalog, resetActorCatalogCaches, type PotionCatalog } from '../api/catalog'
import { Trial, type Screen } from './Trial'
import { Rows, ViewSwitch } from './Listing'
import { CardFinder } from './CardFinder'
import { NO_FINDER } from './finderModel'
import './workspace.css'

const prefix = { cards:'card',events:'event',assets:'art',presets:'trial',characters:'hero',enemies:'foe',encounters:'enc',units:'unit',
  relics:'relic',potions:'potion',actStartRelicPools:'act',medicines:'medicine',recipes:'mix',backpacks:'bag' }
type Props = {session:string,close:()=>void}
export default function Workspace(props:Props) {
  const [loaded,setLoaded]=useState<Loaded>()
  const [problem,setProblem]=useState('')
  useEffect(()=>{
    const abort=new AbortController()
    adminRequest<Loaded>('work',props.session,undefined,abort.signal).then(setLoaded).catch(e=>{if(!abort.signal.aborted)setProblem(why(e))})
    return ()=>abort.abort()
  },[props.session])
  return loaded ? <Editor {...props} loaded={loaded}/> : <main className="admin admin-wait">
    <p role={problem?'alert':'status'}>{problem ? '⚠ '+problem : '読み込み中…'}</p><button onClick={props.close}>戻る</button></main>
}

type Reviewed = {review:string,applied:Item[]}
type Tab = 'list'|'edit'|'preview'
type Note = {tone:'ok'|'error'|'info',text:string}
const sections = [['content','内容'],['placement','登場・絵'],['links','参照・差分']] as const
const when = (at:string) => { const d=new Date(at); return isNaN(d.getTime()) ? at : d.toLocaleString('ja-JP',{dateStyle:'short',timeStyle:'short'}) }

function Editor({session,close,loaded}:{loaded:Loaded}&Props) {
  const [work,setWork]=useState(loaded.work)
  const [items,setItems]=useState(work.draft)
  const [past,setPast]=useState<Item[][]>([])
  const [future,setFuture]=useState<Item[][]>([])
  const [selected,select]=useState('')
  const [trail,setTrail]=useState<string[]>([])
  const [kind,setKind]=useState<Kind>('cards')
  const [query,search]=useState('')
  const [note,setNote]=useState<Note>({tone:'info',text:''})
  // 入力の検証（of = どの時点の入力を確かめた結果か）。確かめ直している間も、前の結果（未完成の理由）は出したままにする。
  const [check,setCheck]=useState<{state:'ok'|'invalid',text:string,of:Item[]|null}>({state:'ok',text:'',of:null})
  const [preview,setPreview]=useState<Preview>()
  const [reason,setReason]=useState('')
  const [review,setReview]=useState<Reviewed&{reason:string}>()
  const [conflict,setConflict]=useState<Work>()
  const [restore,setRestore]=useState<number|null>(null)
  const [busy,setBusy]=useState(false)
  // 画面の見せ方（文書を切り替えても変えない）: 狭い窓で見ている枠・編集欄の区分・一覧を出すか・「空から作る」を開いているか・
  // カードを探す窓（開いているか・絞り込みの続き）・試遊条件・画面寸法。
  const [tab,setTab]=useState<Tab>('list')
  const [section,setSection]=useState<typeof sections[number][0]>('content')
  const [listOpen,setListOpen]=useState(true)
  const [createOpen,setCreateOpen]=useState(false)
  const [finding,setFinding]=useState(false)
  const [finder,setFinder]=useState(NO_FINDER)
  const [historyOpen,setHistoryOpen]=useState(false)
  const [shared,share]=useState<Setup>(defaults)
  const [screen,show]=useState<Screen>({size:0,v1:false})
  // プレビューの枠の幅（px）。null の間は既定の割合。境目をドラッグするか、境目で左右キーを押して変える。
  const [wide,setWide]=useState<number|null>(null)
  const columns=useRef<HTMLFieldSetElement>(null)
  const widen=(px:number)=>setWide(Math.round(Math.max(320,Math.min(px,(columns.current?.clientWidth??1366)-(listOpen?587:347)))))
  const dirty=JSON.stringify(items)!==JSON.stringify(work.draft)
  const published=useMemo(()=>work.history.at(-1)?.items ?? [],[work.history])
  const base=useMemo(()=>index([...work.originals,...published]),[work.originals,published])
  const docs=useMemo(()=>index([...base.values(),...items]),[items,base])
  const rows=[...docs.values()]
  const item=docs.get(selected)
  const drafted=items.some(i=>key(i)===selected)
  const refs=summaries(rows)
  for(const kind of Object.keys(kinds))refs[kind]??=[]
  refs.supplies=[...refs.medicines,...refs.potions]
  // 効果「調合する」で選べる品（薬の消耗品 + 専用薬）。効果の文は、プレビューが届いていればサーバーの表示内容から付ける。
  refs.brewables=brewables(rows,preview?.catalogs.potions as PotionCatalog|undefined)
  // 検索は、文書の中身と、一覧に出している名前（名前の無い敵編成は、敵の名前）の両方から探す。
  const results=rows.filter(i=>i.kind in kinds && (query ? (JSON.stringify(i)+title(i,docs)).toLowerCase().includes(query.toLowerCase()) : i.kind===kind))
  const itemRefs=rows.flatMap(i=>references(i,docs).filter(r=>r.target===selected).map(r=>({from:i,...r})))
  const body={revision:work.revision, items, reason, restore}
  const say=(tone:Note['tone'],text:string)=>setNote({tone,text})
  const backTo=trail.filter(k=>docs.has(k)&&k!==selected).at(-1)
  function open(k:string,go?:Tab) {
    if(k!==selected){ if(selected)setTrail([...trail.slice(-19),selected]); select(k) }
    if(go)setTab(go)
  }
  function replace(next:Item[],undo=true) {
    if(undo){setPast([...past.slice(-59),items]);setFuture([])}
    setItems(next);setReview(undefined);setRestore(null);say('info','')
  }
  // 作業中の並びは、編集しても変えない（新しい文書だけ末尾に足す）。
  function edit(i:Item) { replace(items.some(x=>key(x)===key(i)) ? items.map(x=>key(x)===key(i)?i:x) : [...items,i]) }
  function openPool(act:number) {
    const id='act'+act
    const k='actStartRelicPools'
    if(!docs.has(k+'/'+id))edit(blank(k,id))
    open(k+'/'+id,'edit');setSection('content');setKind(k);search('')
  }
  function add(k:Kind,from?:Item,enemy=false) {
    const id=allocate(enemy || k==='cards' && from?.id.startsWith('enemy_')?'enemy':prefix[k],[...rows,...work.history.flatMap(v=>v.items)])
    const next=blank(k,id)
    if(from){
      const copied=rename([from],from,id)[0]
      next.document={...copied.document,name:title(from,docs)+' 写し'}
      delete next.document.code
      if (k==='enemies' || k==='units') next.document.imageId=from.document.imageId
      next.art=from.art
      next.variants=from.variants
    }
    if(k==='characters'){
      const used=new Set(rows.filter(r=>r.kind===k && r.document.characterClass===next.document.characterClass).map(r=>r.document.cardCodeNumber))
      next.document.cardCodeNumber=[1,2,3,4,5,6,7,8,9,0].find(n=>!used.has(n))??0
    }
    edit(next);open(key(next),'edit');setSection('content');setKind(k);search('')
  }
  useEffect(()=>{
    if(!dirty)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  useEffect(()=>{
    const cancel=new AbortController()
    const timer=setTimeout(()=>{
      adminRequest<Preview>('preview',session,{revision:work.revision,items},cancel.signal).then(p=>{
        if(!cancel.signal.aborted){setPreview(p);setCheck({state:'ok',text:'',of:items})}
      }).catch(e=>{if(!cancel.signal.aborted)setCheck({state:'invalid',text:why(e),of:items})})
    },200)
    return ()=>{clearTimeout(timer);cancel.abort()}
  },[items,session,work.revision])
  async function save(action:'draft'|'review'|'apply',version:number|null=null){
    if(action==='review' && version===null && !items.some(i=>i.publish)){
      say('error','通常登場にした文書がありません。出したい文書の「通常登場」をオンにしてから検証します。')
      return
    }
    setBusy(true)
    try {
      if(action==='review'){
        const r=await adminRequest<Reviewed>('review',session,{...body,restore:version})
        setReview({...r,reason});setRestore(version);setHistoryOpen(false);say('info','')
      } else {
        let token=review?.review
        if(action==='apply' && review && review.reason!==reason){
          // 差分を見た後で変更理由を書いた時は、理由だけ替えて確認を取り直す。中身まで変わっていたら反映せず、差分を見せ直す。
          const again=await adminRequest<Reviewed>('review',session,body)
          if(JSON.stringify(again.applied)!==JSON.stringify(review.applied)){
            setReview({...again,reason});say('error','確認の後に内容が変わりました。差分を見直してください。')
            return
          }
          token=again.review
        }
        const r=await adminRequest<PickResult>(action,session,{...body,review:token})
        setWork({...work,...r});setItems(r.draft);setPast([]);setFuture([]);setReview(undefined);setRestore(null)
        if(action==='apply'){
          setReason('')
          try {
            const art=await fetch('/api/v1/catalog/art',{cache:'no-store'})
            if(!art.ok)throw Error()
            window.developmentArt=await art.json()
            resetActorCatalogCaches()
            await refreshCardCatalog()
          } catch {
            say('error','反映済み。表示の再取得に失敗したため、通常画面を再読込してください。')
            return
          }
        }
        say('ok',action==='draft'?'下書き保存済み':'開発に反映しました。新しいランから有効です。')
      }
    }catch(e){
      say('error',(action==='draft'?'保存できません: ':'反映できません: ')+why(e))
      if(e instanceof AdminError && e.status===409) {
        setReview(undefined)
        try {setConflict((await adminRequest<Loaded>('work',session)).work)}
        catch(err){say('error',why(err))}
      }
    }
    finally{setBusy(false)}
  }
  type PickResult = Pick<Work,'revision'|'history'|'draft'>
  const failing=check.state==='invalid' ? check.text : note.tone==='error' ? note.text : ''
  const target=mentioned(failing,docs)
  // 今の入力をまだ確かめ終えていない間（入力の直後）は、試遊の計算も待たせる。
  const fresh=check.of===items
  const state=check.state==='invalid' ? '⚠ 未完成: '+readable(check.text,docs) : fresh ? '✓ 検証済み' : '… 確認中'
  const current=work.history.at(-1)?.number ?? 0
  // 反映で変わる文書を、今の開発版と比べて 1 件ずつ出す（追加・変更・取り下げ。取り下げた文書が組込にあれば、組込の内容へ戻る）。
  const changes=useMemo(()=>{
    if(!review)return []
    const after=index(review.applied)
    const builtin=index(work.originals)
    const plain=(i?:Item)=>i ? {...i,new:undefined,publish:undefined} : {document:{}}
    return [...new Set([...published.map(key),...after.keys()])].map(k=>{
      const was=base.get(k), now=after.get(k)??builtin.get(k)
      const label=!was ? '追加' : after.has(k) ? '変更' : now ? '組込へ戻す' : '取り下げ'
      // 分類と ID は見出しに出すので、差分の行からは外す（文書の中身は「$.document.」で始まる）。
      const lines=!was||now ? differences(plain(was),plain(now)).filter(l=>!l.startsWith('$.kind')&&!l.startsWith('$.id'))
        : ['開発版から外します（この文書は出なくなります）。']
      return {k,label,shown:(now??was)!,png:now?.document.png,lines}
    }).filter(c=>c.lines.length)
  },[review,published,base,work.originals])
  const problem=note.tone==='error' && note.text ? '✕ '+readable(note.text,docs) : ''
  const cancelReview=()=>{setReview(undefined);setRestore(null)}
  return <main className="admin">
    <header className="bar">
      <button className="wide-only" aria-pressed={listOpen} title="一覧の枠を出す・しまう" onClick={()=>setListOpen(!listOpen)}>☰ 一覧</button>
      <strong>データ管理</strong>
      <span className="chip" title="環境・開発版の番号・旧上書きの数">{work.environment}・開発版 {work.history.length}<span className="roomy-only">・旧上書き {work.overrides}</span></span>
      <span className="chip" data-tone={dirty?'warn':'ok'}>{dirty?'● 未保存':'✓ 保存済み'}</span>
      <span className="grow"/>
      <button disabled={!past.length} title="元に戻す" aria-label="元に戻す" onClick={()=>{setFuture([items,...future]);replace(past.at(-1)!,false);setPast(past.slice(0,-1))}}>↶<span className="roomy-only"> 元に戻す</span></button>
      <button disabled={!future.length} title="やり直す" aria-label="やり直す" onClick={()=>{setPast([...past,items]);replace(future[0],false);setFuture(future.slice(1))}}>↷<span className="roomy-only"> やり直す</span></button>
      <button disabled={busy} onClick={()=>save('draft')}>下書き保存</button>
      <button disabled={busy} aria-label="反映前の検証・差分" onClick={()=>save('review')}><span className="wide-only">反映前の</span>検証・差分</button>
      <button onClick={()=>setHistoryOpen(true)}>反映履歴</button>
      <button aria-label="管理を終了" onClick={()=>{if(!dirty||confirm('未保存の作業を破棄しますか？'))close()}}><span className="wide-only">管理を</span>終了</button>
    </header>
    <div className="status" role="status">
      {work.sourceChanged && <span className="stale" title="サーバーを起動した後に、ディスクの原本（組込データ）が書き換わっています。この画面は起動時の版を元にしています。新しい原本で作業するには、サーバーを再ビルドして起動し直してください。">⚠ 原本変更あり・起動時の版で編集中</span>}
      <span data-state={check.state==='ok'&&!fresh?'checking':check.state} title={state}>{state}</span>
      {target && target!==selected && <button onClick={()=>open(target,'edit')}>該当を開く</button>}
      {note.text && <span data-tone={note.tone} title={readable(note.text,docs)}>{problem || (note.tone==='ok'?'✓ ':'')+readable(note.text,docs)}</span>}
    </div>
    <nav className="tabs" aria-label="表示する枠">
      <button aria-pressed={tab==='list'} onClick={()=>setTab('list')}>一覧</button>
      <button aria-pressed={tab==='edit'} onClick={()=>setTab('edit')}>編集{item?'：'+title(item,docs):''}</button>
      <button aria-pressed={tab==='preview'} onClick={()=>setTab('preview')}>プレビュー</button>
    </nav>
    <fieldset ref={columns} disabled={busy || !!review || !!conflict || historyOpen || finding} className="columns" data-tab={tab} data-list={listOpen?'on':'off'}
      data-split={wide?'on':undefined} style={wide?{'--preview':wide+'px'} as CSSProperties:undefined}>
      <aside className="pane list">
        <div className="fixed">
          {/* 15 個のボタンは場所を取るので、ふだんは畳む。 */}
          <div className="list-head"><h2>空から作る</h2>
            <button className="fold" aria-expanded={createOpen} aria-controls="admin-create" aria-label={'作る物の一覧を'+(createOpen?'閉じる':'開く')}
              onClick={()=>setCreateOpen(!createOpen)}>{createOpen?'▴ 閉じる':'▾ 開く'}</button></div>
          <div className="create" id="admin-create" hidden={!createOpen}>
            {(['cards','events','assets','presets','enemyCard','characters','enemies','encounters','units','relics','potions','medicines','recipes','backpacks'] as const).map(k=>
              k==='enemyCard' ? <button key={k} aria-label="敵札を空から作る" onClick={()=>add('cards',undefined,true)}>敵札</button>
              : <button key={k} aria-label={kinds[k]+'を空から作る'} onClick={()=>add(k)}>{kinds[k]}</button>)}
            <select aria-label="開始レリックの層を選ぶ" value="" onChange={e=>openPool(Number(e.target.value))}>
              <option value="" disabled>層開始</option>
              {[1,2,3].map(act=><option value={act} key={act}>第{act}層</option>)}
            </select>
          </div>
          <h2>作業中 <small>{items.length} 件</small></h2>
          <div className="working">
            {items.map(i=><button className="row" key={key(i)} title={i.id} aria-pressed={key(i)===selected} onClick={()=>open(key(i))}>
              <span className="tag" data-on={i.publish}>{i.publish?'通常':'試遊'}</span><span className="name">{title(i,docs)}</span><small>{kinds[i.kind as Kind]}</small></button>)}
          </div>
          <div className="list-head"><h2 title={query?'名前・ID・効果の文字で、全分類から探しています':undefined}>一覧 <small>{results.length} 件{query?'（全分類）':''}</small></h2><ViewSwitch/></div>
          <div className="filter">
            <select aria-label="分類" value={kind} onChange={e=>{setKind(e.target.value as Kind);search('')}}>
              {Object.entries(kinds).map(([k,label])=><option key={k} value={k}>{label}</option>)}
            </select>
            <input type="search" aria-label="検索" placeholder="検索" title="名前・ID・効果の文字で、全分類から探します" value={query} onChange={e=>search(e.target.value)}/>
          </div>
          <button title="カードを大きな画像で並べ、絞り込み・並び替えて選びます" onClick={()=>setFinding(true)}>カードを大きく見て探す</button>
        </div>
        <Rows items={results} selected={selected} docs={docs} mixed={!!query} open={open}
          sub={i=>String((i.kind==='cards' && preview?.cards[i.id]?.code) || i.document.code || i.id)}/>
      </aside>
      <section className="pane edit" key={selected}>
        {!item ? <p className="empty">「空から作る」を開いて作るか、一覧から選ぶと、ここで編集できます。</p> : <>
          <div className="fixed">
            <div className="heading">
              <button disabled={!backTo} title="前に開いていた文書へ戻る" aria-label="前の文書へ戻る" onClick={()=>{setTrail(trail.slice(0,trail.lastIndexOf(backTo!)));select(backTo!)}}>←</button>
              <h2>{kinds[item.kind as Kind]}「{title(item,docs)}」</h2><code>{item.id}</code>
              <span className="grow"/>
              {item.kind!=='presets' && <label className="check" title={base.has(selected)
                ? 'オンにすると、この文書の編集を次の「開発に反映」に含めます（オフの間は試遊だけ）'
                : 'オフの間は試遊だけで、ゲームには登場しません'}>
                <input type="checkbox" checked={item.publish} onChange={e=>edit({...item,publish:e.target.checked})}/>通常登場</label>}
            </div>
            <div className="actions">
              {item.kind==='actStartRelicPools' ? <button onClick={()=>edit({...item,publish:false,document:{act:item.document.act,relicIds:[]}})}>空から作る</button>
                : <button onClick={()=>add(item.kind as Kind,item)}>複製</button>}
              <label className="button" aria-disabled={item.kind==='presets'||item.kind==='assets'} title={'ファイル名は '+item.id+'.json'}>JSON 取込
                <input type="file" accept=".json,application/json" disabled={item.kind==='presets'||item.kind==='assets'} onChange={async e=>{
                  const file=e.target.files?.[0]
                  e.target.value=''
                  if(!file)return
                  if(file.size>1000000){say('error','1 MB 以内のファイルを指定してください');return}
                  setBusy(true)
                  try{
                    const imported=await adminRequest<Item>('import',session,{items,target:item,fileName:file.name,text:await file.text()})
                    edit(imported)
                    say('ok','取込済み。「参照・差分」で差分を確認してから保存してください。')
                  }catch(err){say('error','取り込めません: '+why(err))}
                  finally{setBusy(false)}
                }}/>
              </label>
              <a className="button" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(item.document,null,2))} download={item.id+'.json'}>JSON 書出し</a>
              <button disabled={!drafted} title={base.has(selected)?'この文書の編集をやめて、反映済みの内容へ戻します':'この下書きを作業から消します'}
                onClick={()=>{replace(items.filter(x=>key(x)!==selected));if(!base.has(selected))select('')}}>{base.has(selected)?'編集を取り消す':'下書きを削除'}</button>
              <span className="grow"/>
              <span className="seg" role="group" aria-label="編集する区分">
                {sections.map(([id,label])=><button key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>
                  {label}{id==='links'?' '+(references(item,docs).length+itemRefs.length):''}</button>)}
              </span>
            </div>
            <p className="problem" role="alert">{target===selected && failing ? '⚠ '+readable(failing,docs) : ''}</p>
          </div>
          <div className="body">
            {section==='content' && <>
              {item.kind==='cards' && <div className="helpers"><button onClick={()=>{ const doc=structuredClone(item.document); const v=(doc.versions as {version:string,spec:Record<string,unknown>}[]).find(x=>x.version===doc.activeVersion); if(v){v.spec.effects=[...(v.spec.effects as unknown[]??[]),{action:'attack',scope:'single',side:'enemy',amount:0,amountSource:'selfAttack',amountScalePercent:120}];edit({...item,document:doc})} }}>単体アタックを追加（A 120%）</button></div>}
              <Fields item={item} refs={refs} meta={loaded.meta.enums} change={edit} docs={docs}
                original={work.originals.find(i=>key(i)===selected)}/>
            </>}
            {section==='placement' && <div className="form">
              {item.kind==='actStartRelicPools' ? <p>対象の層は固定です。候補に加えたレリックは通常入手から外れます。</p> : item.new ? <form onSubmit={e=>{
                e.preventDefault()
                const id=String(new FormData(e.currentTarget).get('id'))
                if(['characters','enemies','units'].includes(item.kind) && (id==='hero'||['characters','enemies','units'].some(k=>docs.has(k+'/'+id)))){
                  say('error','登場人物の ID が重複しています。別の ID にしてください。');return
                }
                if(docs.has(item.kind+'/'+id)||work.history.some(v=>v.items.some(i=>i.id===id&&i.kind===item.kind))){say('error','使用済みの ID です。別の ID にしてください。');return}
                replace(rename(items,item,id));select(item.kind+'/'+id)
              }}><label>ID<input name="id" pattern="[a-z][a-z0-9_\-]*" title="英小文字で始め、英小文字・数字・_・- を使います" defaultValue={item.id} required/></label><button>ID を変更</button></form>
              : <Selector title="廃止して後継へ（旧ランは旧版）" kind={item.kind} refs={refs} id={item.successor}
                change={id=>edit({...item,successor:id||null})}/>}
              <Placement item={item} refs={refs} docs={docs} change={edit}/>
            </div>}
            {section==='links' && <>
              <h3>参照先 {references(item,docs).length} 件</h3>
              <div className="links">{references(item,docs).map(r=><button key={r.path} disabled={!docs.has(r.target)||!(r.target.split('/')[0] in kinds)}
                onClick={()=>open(r.target)}>{docs.has(r.target)?readable(r.target,docs):r.target+'（未解決）'}<small>{r.path}</small></button>)}</div>
              <h3>参照元・取得先 {itemRefs.length} 件</h3>
              <div className="links">{itemRefs.map(r=><button key={key(r.from)+r.path} disabled={!(r.from.kind in kinds)} onClick={()=>open(key(r.from))}>{title(r.from,docs)}<small>{r.path}</small></button>)}</div>
              <h3>編集中の差分</h3>
              {base.has(selected) ? <pre>{differences(base.get(selected),item).join('\n')||'変更なし'}</pre>
                : <p className="empty">新しい文書です（開発版にはまだありません）。</p>}
            </>}
          </div>
        </>}
      </section>
      <div className="split" role="separator" aria-orientation="vertical" tabIndex={0} aria-label="編集とプレビューの境目" aria-valuenow={wide??undefined}
        title="ドラッグか左右キーで、プレビューの幅を変えます（ダブルクリックで元の幅）"
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))widen(columns.current!.getBoundingClientRect().right-e.clientX)}}
        onDoubleClick={()=>setWide(null)}
        onKeyDown={e=>{
          if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
          e.preventDefault()
          widen((wide??columns.current!.querySelector('.preview')!.clientWidth)+(e.key==='ArrowLeft'?40:-40))
        }}/>
      <section className="pane preview">
        {/* 枠に出すのは、サーバーの候補に入っている文書だけ（model.ts の previewable）。出せない間は、枠の代わりに理由を伝える。 */}
        {item && preview && previewable(item,preview)
          ? <Trial key={selected} item={item} items={items} refs={refs} preview={preview} session={session} labels={loaded.meta.enums.optionLabels}
              blocked={check.state==='invalid'} pending={!fresh} shared={shared} share={share} screen={screen} show={show} docs={docs}/>
          : <><h2>プレビュー</h2><p className="empty">{!item ? '文書を選ぶと、実際のゲーム画面で表示します。'
              : item.kind==='assets' ? '素材は、編集欄の画像で確認します。'
              : preview && inventoryDocument(item.kind) && !preview.inventory ? '所持品を表示・試遊するには、開発サーバー（5114）を最新版で起動してください。'
              : preview && actorDocument(item.kind) && !preview.bestiary ? 'サーバーが前の版のままです。開発サーバー（5114）を再起動すると、登場人物を表示・試遊できます。'
              : check.state==='invalid' ? (target && target!==selected
                  // ほかの作業中の文書が未完成でも、候補全体を確かめられないので表示できない。どの文書かを伝える。
                  ? 'ほかの作業中の文書（'+readable(target,docs)+'）が未完成のため、まだ表示できません。上の状態の行の「該当を開く」で開いて直せます。'
                  : '未完成のため、まだ表示できません。足りない項目は、上の状態の行に出ています。')
              : !preview || !fresh ? '表示を準備しています…'
              : 'この文書は、いまの候補に入っていないため表示できません。'}</p></>}
      </section>
    </fieldset>
    {finding && <CardFinder docs={docs} cards={preview?.cards} drafts={items} selected={selected} start={finder} leave={(next,picked)=>{
      setFinder(next);setFinding(false)
      if(picked){open(picked,'edit');setKind('cards');search('')}
    }}/>}
    {historyOpen && <div className="dialog" role="dialog" aria-modal="true" aria-label="反映履歴" onKeyDown={e=>{if(e.key==='Escape')setHistoryOpen(false)}}><div>
      <h2>反映履歴</h2>
      <div className="body">
        {[...work.history].reverse().map(v=><div className="version" key={v.number}><b>#{v.number}</b><span>{when(v.at)}</span><span className="grow">{v.reason||'（理由なし）'}・{v.items.length} 件</span>
          {v.number===current && <span className="tag" data-on="true">今の版</span>}
          <button disabled={busy||v.number===current} onClick={()=>save('review',v.number)}>版 {v.number} を復元</button></div>)}
        <div className="version"><b>#0</b><span/><span className="grow">基準版（反映する前）</span>
          {current===0 && <span className="tag" data-on="true">今の版</span>}
          <button disabled={busy||current===0} onClick={()=>save('review',0)}>版 0 を復元</button></div>
      </div>
      <footer><p className="problem" role="alert">{problem}</p><button autoFocus onClick={()=>setHistoryOpen(false)}>閉じる</button></footer>
    </div></div>}
    {conflict && <div className="dialog" role="dialog" aria-modal="true" aria-label="保存先が更新されています"><div>
      <h2>保存先が更新されています</h2>
      <div className="body">
        <p>保存した時点の下書きを基準にした差分です。相手の変更を取り込んでから、もう一度確認してください。</p>
        <h3>自分の変更</h3><pre>{differences(Object.fromEntries(index(work.draft)),Object.fromEntries(index(items))).join('\n')||'なし'}</pre>
        <h3>相手の変更</h3><pre>{differences(Object.fromEntries(index(work.draft)),Object.fromEntries(index(conflict.draft))).join('\n')||'なし'}</pre>
        <h3>反映された変更</h3><pre>{differences(Object.fromEntries(index(published)),Object.fromEntries(index(conflict.history.at(-1)?.items??[]))).join('\n')||'なし'}</pre>
      </div>
      <footer>
        <button onClick={()=>setConflict(undefined)}>戻る</button>
        <button onClick={()=>{
          setWork(conflict);setConflict(undefined);setItems(conflict.draft);setPast([]);setFuture([]);say('info','保存先から再読込しました')
        }}>自分の作業を破棄して再読込</button>
        <button onClick={()=>{
          const mine=index(items)
          const old=index(work.draft)
          const merged=index(conflict.draft)
          for(const id of new Set([...mine.keys(),...old.keys()])){
            if(differences(old.get(id),mine.get(id)).length){
              const value=mine.get(id)
              if(value)merged.set(id,value)
              else merged.delete(id)
            }
          }
          setWork(conflict);setConflict(undefined);replace([...merged.values()])
        }}>自分が変えた文書のみ手元を採用</button>
      </footer>
    </div></div>}
    {review && <div className="dialog review" role="dialog" aria-modal="true" aria-label="反映前の検証・差分" onKeyDown={e=>{if(e.key==='Escape')cancelReview()}}><div>
      <h2>開発版 {work.history.length} → {work.history.length+1} {restore!=null?'（版 '+restore+' を復元）':''}</h2>
      <div className="body">
        <p>既存のランは、始めた時の版のまま続きます。組込・共有版は変えません。</p>
        {changes.length===0 && <p className="empty">差分なし</p>}
        {changes.map(c=><details key={c.k} open={changes.length<4}>
          <summary><span className="tag" data-on={c.label==='追加'}>{c.label}</span> {kinds[c.shown.kind as Kind]??c.shown.kind}「{title(c.shown,docs)}」 <small>{c.shown.id}・{c.lines.length} 項目</small></summary>
          <pre>{c.lines.join('\n')}</pre>
          {typeof c.png==='string' && <img src={c.png} alt={name(c.shown)}/>}</details>)}
      </div>
      <footer>
        <input autoFocus aria-label="変更理由" placeholder="変更理由（履歴に残ります）" value={reason} onChange={e=>setReason(e.target.value)}/>
        <p className="problem" role="alert">{problem}</p>
        <button onClick={cancelReview}>戻る</button>
        <button disabled={busy} onClick={()=>save('apply')}>開発に反映</button>
      </footer>
    </div></div>}
  </main>
}
