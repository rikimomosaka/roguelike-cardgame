/* The Karmic Summoner | Phase 3, original score & instruments, 2026-12-13.
   No samples or runtime dependencies. See README.md. */
const KarmicScore = (() => {
  'use strict'
  const rate = 48000
  const hz = note => 440 * 2 ** ((note - 69) / 12)
  const table = Float32Array.from({length: 65536}, (_, i) => Math.sin(i * Math.PI / 32768))
  const sin = cycles => table[(cycles * 65536) & 65535]

  // 表示順、試聴名、テンポ、AとBの聴きどころ。小節数は下の低音譜と一致する。
  const music = [
    ['title','タイトル・メニュー',72,'木の胴を持つ撥弦と低い持続音','遠くで応えるガラスと柔らかな息'],
    ['map','マップ',84,'歩幅を刻む木片と弦の輪唱','波打つ低音と裏拍の光'],
    ['shop','商店',84,'跳ねる木琴と短い低弦','小さな時計と真鍮の響き'],
    ['battle','通常戦闘',108,'低弦の刻みと皮の打音','ずれる重心と脈打つ低音'],
    ['boss','ボス戦闘',126,'三拍ごとに迫る太鼓と弓弦','逆行する低音と鐘の応答'],
  ]
  const phrases = [
    ['elite','強敵の登場',2.2], ['victory','勝利',3], ['defeat','敗北',4],
    ['clear','クリア',4.5], ['return','途中帰還',2.1], ['retreat','放棄',0.48],
    ['opening','戦闘開始',0.85], ['turn','ターン開始',0.54], ['turnEnd','ターン終了',0.6],
    ['ready','準備完了',0.22], ['cancel','準備解除',0.22], ['start','全員の準備完了',0.92],
  ]
  const cards = [
    ['play','カード使用',0.19], ['reserve','アタック予約',0.42], ['draw','ドロー',0.16],
    ['discard','捨札への移動',0.2], ['exhaust','除外',0.39], ['shuffle','シャッフル',0.46],
    ['add','カード生成',0.32], ['recover','カード回収',0.38], ['combo','コンボ 1〜15',4.4],
    ['gauge','ゲージ増加',0.17], ['arm','伏策の待機',0.27], ['trigger','伏策の発動',0.43],
    ['reenact','再演',0.4], ['finisher','フィニッシャー',0.64], ['legend','伝説のカード',1.06],
  ]
  const combat = [
    ['swing','攻撃の始動',0.21], ['damage','ダメージ',0.26], ['shield','ブロック獲得',0.26],
    ['block','ブロック消費・完全防御',0.32], ['partial','部分防御',0.34],
    ['heal','回復',0.56], ['buff','強化',0.43], ['debuff','弱体',0.46], ['poison','毒',0.26],
    ['energy','エナジー獲得',0.28], ['summon','召喚',0.76], ['potion','ポーション使用',0.32],
    ['down','戦闘不能',0.65], ['tactical','戦技',0.66], ['ultimate','奥義',1.82], ['trait','特性',0.2],
  ]
  const ui = [
    ['click','通常操作',0.064], ['confirm','決定',0.15], ['back','戻る',0.14], ['error','操作失敗',0.23],
    ['vote','行き先の投票',0.095], ['move','移動の確定',0.4], ['support','協力プレイの支援受取',0.48],
    ['purchase','購入',0.34], ['reward','報酬受取',0.25], ['remove','カードの除去',0.31],
    ['upgrade','カードの強化',0.35], ['reroll','再抽選',0.35], ['fire','休憩',1.15], ['event','イベントの結果',0.74],
    ...[0,1,2,3].map(n => ['luck'+n,'サモンの開示・運 '+n,0.62]), ['promote','昇格',0.93],
  ]
  const groups = [['楽曲',music],['進行・決着',phrases],['カード',cards],['戦闘',combat],['操作・探索',ui]]

  // 各小節の根音と転回。Aは開放五度の響き、Bは余白のある短七度・九度。
  const bass = {
    title: [[38,34,41,36,38,31,34,33,38,41,36,33],[38,36,34,31,34,38,41,33,31,34,36,33]],
    map: [[38,41,36,31,34,41,43,33,38,36,34,36],[38,31,36,41,34,36,38,33,34,31,36,33]],
    shop: [[38,43,36,41,34,38,31,33],[38,36,41,34,43,41,36,33]],
    battle: [[38,38,34,36,31,34,38,33,38,41,34,36,43,41,36,33],
             [38,34,38,36,38,34,31,33,41,36,38,34,31,36,34,33]],
    boss: [[38,38,31,34,38,36,34,33,38,41,36,31,34,31,38,33],
           [38,36,38,33,34,38,31,33,38,34,36,38,41,36,34,33]],
  }
  const contour = {
    title: [[62,69,76,74,72,69],[62,69,76,65,69,64]],
    map: [[62,69,76,77,72,69],[74,69,64,67,69,77]],
    shop: [[62,69,76,72,74,69],[62,69,76,65,64,60]],
    battle: [[62,69,76,72,69,65],[62,69,76,67,65,60]],
    boss: [[52,45,38,41,43,45],[52,45,38,36,41,43]],
  }

  // 拍や波形はブラウザー非依存。ループの終端を越えた余韻は先頭へ回す。
  function render(id, variant) {
    const b = variant === 'B' ? 1 : 0
    const row = groups.flatMap(group => group[1]).find(entry => entry[0] === id)
    if (!row) throw Error(id)
    const roots = bass[id]?.[b]
    const beat = 60 / row[2]
    const seconds = roots ? roots.length * 4 * beat : row[2]
    const out = new Float32Array(Math.round(rate * seconds))
    const n = out.length
    let seed = 9143 + b * 4711
    for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) >>> 0
    function noise() {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
      return seed / 2147483648 - 1
    }
    function voice(time, kind, f, length, level, slide = 0) {
      const start = Math.round(time * rate)
      let size = Math.ceil(length * rate)
      if (!roots) size = Math.min(size, n - start)
      const soft = kind === 'air' || kind === 'bow'
      const rise = Math.min(size * .23, rate * (soft ? .17 : kind === 'breath' ? .035 : .002))
      const fall = Math.min(size * .34, rate * (soft ? .32 : .022))
      const step = f / rate
      const bend = slide / size
      const detune = 1.002 + noise() * .001
      const decay = Math.exp(-(soft ? .85 : kind === 'glass' ? 4 : 5.8) / size)
      const pitchDrop = Math.exp(-1 / (rate * .017))
      const filter = Math.min(.96, 4.5 * step)
      let phase = 0, amp = level, transient = 1, low = 0, slow = 0
      for (let i = 0; i < size; i++) {
        const t = i / rate
        phase += step * (1 + i * bend + (kind === 'drum' ? 2.7 * transient : 0))
        const p = phase
        let value
        switch (kind) {
          case 'bow':
            value = .55*sin(p) + .32*sin(p*detune) + .23*sin(p*2+.05*sin(4*t)) + .11*sin(p*3)
            break
          case 'air':
            value = .5*sin(p+.1*sin(4.1*t)) + .45*sin(p/detune) + .12*sin(3*p*detune)
            break
          case 'glass':
            value = .8*sin(p+.065*sin(2.01*p)) + .21*sin(2.754*p) + .1*sin(4.07*p)
            break
          case 'metal':
            value = .46*sin(p)+.32*sin(1.47*p)+.23*sin(2.63*p)+.17*sin(4.23*p)+.17*noise()*transient
            break
          case 'wood':
            value = .85*sin(p)+.36*sin(2.82*p)+.25*sin(4.3*p)*transient+.21*noise()*transient
            break
          case 'paper':
          case 'breath': {
            const random = noise()
            low += filter * (random - low)
            slow += .09 * filter * (low - slow)
            value = (low - slow) * (kind === 'paper' ? 1+.3*sin(76*t) : 2.5*sin(i/size*.5))
            break
          }
          case 'drum':
            value = .84*sin(p)+.25*sin(1.62*p)+.22*noise()*transient
            break
          default:
            value = .73*sin(p)+.25*sin(p*2.001)+.16*sin(p*3.007)+.14*transient*sin(p*5.04)
        }
        const envelope = Math.min(1, i/rise, (size-1-i)/fall)
        out[(start+i)%n] += value * amp * envelope
        amp *= decay
        transient *= pitchDrop
      }
    }

    function song() {
      const fast = id === 'boss' || id === 'battle'
      const boss = id === 'boss'
      const shop = id === 'shop'
      const motif = contour[id][b]
      function note(at, kind, pitch, sustain, gain) {
        voice(at * beat,kind,hz(pitch),sustain * beat,gain)
      }
      roots.forEach((root, bar) => {
        const at = bar * 4
        const part = bar % 4
        const third = [38,31,43,33].includes(root) ? 3 : 4
        const chord = [root,root+7,root+12,root+12+third,root+19,root+24]
        const shift = shop && part === 3 ? .08 : 0
        const rest = boss && bar === 0 ? 1 : 0
        const swell = 1 + .18 * sin((bar-1)/roots.length)
        // 弦の持続と近い音域の二声。四小節ごとに伴奏の密度を変える。
        note(at+rest,b ? 'air':'bow',root,4.3-rest,.29*swell)
        note(at+.05+rest,b ? 'air':'bow',chord[b ? 1 : 3],3.9-rest,.105*swell)
        if (bar >= 4 && part !== 3) note(at+1.07,'air',chord[4],3.4,.086)
        if (fast) {
          const pattern = b ? [0,.75,1.5,2.5,3.25] : [0,.5,1,1.5,2,2.5,3,3.5]
          pattern.forEach((x,i) => {
            if (x < rest || (bar % 8 === 7 && x > 2)) return
            const pitch = chord[(i+part)%4===3 ? 1 : i%2 ? 2 : 0]
            note(at+x,b ? 'wood':'string',pitch,b ? .64:.47,i%2 ? .19:.31)
            if (bar >= 4 && i%2) voice((at+x)*beat,'paper',b ? 3200:1850,.09,.064)
          })
          for (const tick of (b ? [0,1.5,2.25,3.5] : [0,2,2.75])) {
            if (tick < rest) continue
            voice((at+tick)*beat,'drum',b ? 54:72,.33,tick===0 ? .44:.26)
          }
          if (boss) {
            for (let tick=0;tick<4;tick++) if ((at+tick-1)%3===0) {
              voice((at+tick)*beat,b ? 'metal':'drum',b ? 170:122,.52,.28)
            }
          }
        } else {
          const taps = shop ? [0,.67,1.5,2,2.67,3.5] : b ? [.5,1.5,2.25,3.5] : [0,1,2.5,3]
          const walk = b ? [2,1,4,3,2,1] : [1,3,2,4,3,5]
          taps.forEach((x,i) => {
            if (id==='title' && (bar<2 || i%2)) return
            note(at+x+shift,b ? 'glass':shop ? 'wood':'string',chord[walk[i]],shop ? .6:1.45,
              (shop ? .17:.097) * (1+noise()*.12))
          })
          if (id==='map' || shop) {
            for (const x of (b ? [.75,2.5] : [1,3])) {
              voice((at+x)*beat,'wood',shop ? 790:395,.068,.085)
              voice((at+x+.03)*beat,'paper',1500,.08,.04)
            }
          }
        }
        // 2音と空白、応答の1音。中間部は和音に沿った別旋律。
        const lead = b ? 'glass' : shop ? 'wood' : 'string'
        if (part===0) {
          const line = bar===4 ? [chord[3],chord[4],chord[2]] : motif.slice(0,3)
          const times = b ? [0,.75,2.25] : [0,.5,2]
          line.forEach((pitch,i) => note(at+rest+times[i],lead,pitch,i===2 ? 2.6:1.16,fast ? .36:.32))
        } else if (part===1 || part===3) {
          const response = part===1 ? motif.slice(3) : [chord[4],chord[3],chord[2]]
          const times = part===1 ? (b ? [.25,1.5,3] : [1,1.5,2.5]) : [.5,1,2]
          response.forEach((pitch,i) => note(at+times[i],bar===3 && b ? 'air':lead,pitch,1.66,.22))
        } else if (bar>=4 || fast) {
          const turn = b ? [3,2,4,5] : [4,3,2,1]
          turn.forEach((k,i) => note(at+[.5,1.5,2,3.5][i],b ? 'string':'glass',chord[k],1.3,.14))
        }
      })
      // 反射を一周分の信号に重ねる。境界で残響を切り落とさない。
      const dry = out.slice()
      for (const [delay,gain] of [[.043,.11],[.071,.075],[beat*.75,b ? .17:.09],[beat*1.5,.052]]) {
        const lag = Math.round(delay * rate)
        for (let i=0;i<n;i++) out[i] += dry[(i+n-lag)%n]*gain
      }
    }

    function effect() {
      const tap = b ? 'metal':'wood'
      const ring = b ? 'glass':'string'
      const body = b ? 64:95
      const strike = (time,pitch,length,amp=1,slide=0) =>
        voice(time,tap,pitch*(b ? 1.25:1),length,amp,slide)
      const rustle = (time,len,amp=1) => voice(time,'paper',b ? 5500:2650,len,amp)
      const thump = (time,len,amp=1) => voice(time,'drum',body,len,amp,-.16)
      function line(notes,times,len,amp=1,kind=ring) {
        notes.forEach((pitch,i)=>voice(times[i],kind,hz(pitch),len,amp*(1-.05*i)))
      }
      function guard() { voice(0,'metal',b ? 364:216,.31,.82); strike(.012,785,.092,.46) }
      function damage() { thump(0,.25); strike(.006,b ? 200:300,.084,.54,-.33); rustle(.001,.087,.56) }
      switch(id) {
        case 'elite':
          thump(0,.39); thump(.34,.43)
          line(b ? [45,46,38]:[38,45,50],[.45,.69,1.08],1.16,.7)
          break
        case 'victory': case 'clear': case 'start': {
          const scale = id==='start' ? .28 : 1
          const tail = id==='clear' ? 3.1:2.3
          line(b ? [62,69,76,73]:[62,69,76,78],[0,.15,.54,.81].map(x=>x*scale),tail*scale,.68)
          line(b ? [35,42,50]:[38,45,54],[.53,.57,.62].map(x=>x*scale),tail*scale,.31,'bow')
          if (id==='clear') line([81,78,86],[1.24,1.5,2.1],2.4,.56,'glass')
          break
        }
        case 'defeat':
          line(b ? [50,45]:[62,57],[0,.42],3,.71)
          line(b ? [34,41]:[38,45],[.5,.55],3.45,.58,'bow')
          voice(1.32,'breath',260,1.52,.21)
          break
        case 'return': line([57,62,76],[0,.28,.76],1.35,.65); break
        case 'retreat': rustle(0,.24); strike(.15,166,.31,.56,-.52); break
        case 'opening': thump(.04,.65); strike(0,384,.31,.6); break
        case 'turn': line([57,62],[0,b ? .15:.087],.4); break
        case 'turnEnd': thump(.03,.55); strike(0,193,.21,.6); break
        case 'ready': strike(0,440,.07); strike(.054,880,.15,.75); break
        case 'cancel': strike(0,810,.06); strike(.079,366,.14,.71,-.17); break
        case 'play': rustle(0,.126,.79); strike(b ? .033:.049,242,.14,.86); break
        case 'reserve': voice(0,ring,b ? 440:293.66,.42,1,.27); break
        case 'draw': rustle(0,.155); rustle(.042,.077,.46); if(b) strike(.028,960,.087,.22); break
        case 'discard': strike(0,326,.096,.33,-.32); rustle(.024,.17); break
        case 'exhaust': voice(0,'breath',b ? 2350:1050,.39,1); voice(.016,ring,260,.34,.4,-.86); break
        case 'shuffle': case 'reroll':
          for(let i=0;i<5;i++) rustle(i*(id==='shuffle'?.079:.054),.113,.54+.36*sin(i*.28))
          if(b) strike(.19,580,.1,.19)
          break
        case 'add': rustle(0,.1); line([62,74],[.03,.094],.22,.56); break
        case 'recover': line([76,69,62],[0,.047,.11],.26); break
        case 'combo':
          for(let i=0;i<15;i++) {
            const t = i*.265
            const pitch = 50+[0,2,3,5,7,9,10,12,14,15,17,19,21,22,24][i]
            voice(t,ring,hz(pitch),.246,.67)
            if(i%5===4) {
              voice(t+.013,'glass',hz(pitch+7),.28,.26)
              if(i>=9) voice(t+.02,'string',hz(pitch+12),.34,.19)
              if(i===14) thump(t,.45,.38)
            }
          }
          break
        case 'gauge': voice(0,ring,660,.17,.6,.08); break
        case 'arm': rustle(0,.12); strike(.052,310,.215,.5,-.38); break
        case 'trigger': strike(0,310,.12); line([57,69],[.03,.078],.35,.83); break
        case 'reenact': line([64,64],[0,.144],.23); break
        case 'finisher': thump(0,.54); line([57,50,38],[0,.074,.17],.47); break
        case 'legend': line([69,76,81,86],[0,.046,.156,.28],.78,.69); strike(.24,970,.32,.23); break
        case 'swing': voice(0,'breath',b ? 1850:810,.21,1); rustle(.067,.13,.36); break
        case 'damage': damage(); break
        case 'shield': strike(0,388,.12); strike(.045,592,.19,.75); voice(.08,ring,440,.18,.48); break
        case 'block': guard(); break
        case 'partial': guard(); damage(); break
        case 'heal': line([57,62,69],[0,.08,.16],.4,.86); voice(0,'air',293,.55,.33); break
        case 'buff': line([62,66,69],[0,.046,.082],.34); break
        case 'debuff': line([63,57,53],[0,.06,.103],.35); break
        case 'poison': voice(0,ring,b ? 356:233,.21,.86,1.17); strike(.113,220,.14,.41); break
        case 'energy': line([76,81],[0,.028],.25,.76); break
        case 'summon': thump(.01,.41); voice(.026,'metal',b ? 596:392,.73,.45); line([50,69],[.09,.14],.62,.51); break
        case 'potion': strike(.014,624,.138,.71,.45); rustle(.024,.24,.38); voice(.1,ring,914,.196,.36,-.21); break
        case 'down': voice(0,ring,146,.65,.88,-.61); thump(.14,.49,.62); break
        case 'tactical': strike(0,366,.19); strike(.091,549,.16); line([50,62],[.12,.18],.47,.81); break
        case 'ultimate':
          voice(0,'breath',b ? 1780:685,.53,.63)
          line([50,57,64],[.22,.37,.78],1.03,.92)
          thump(.78,.72); line([62,69],[.78,.83],.97,.36,'air'); break
        case 'trait': line([b ? 64:62],[0],.2); break
        case 'click': strike(0,b ? 610:824,.062,1,-.12); rustle(0,.03,.24); break
        case 'confirm': strike(0,559,.079); strike(.033,838,.11,.66); break
        case 'back': strike(0,570,.14,.8,-.44); break
        case 'error': strike(0,225,.113); strike(.106,180,.12,.85); break
        case 'vote': strike(0,435,.09,.77); break
        case 'move': line([50,57],[0,.065],.32,.68); strike(.09,582,.13,.36); break
        case 'support': line([69,76,74],[0,.048,.166],.3,.72); break
        case 'purchase': voice(0,'metal',b ? 1120:888,.33,.76); strike(.07,1450,.115,.3); break
        case 'reward': strike(.012,518,.12); line([69,74],[.044,.074],.17,.66); break
        case 'remove': voice(0,'breath',b ? 3150:1850,.29,.94); rustle(.082,.12); break
        case 'upgrade': strike(0,258,.25); voice(.026,'metal',b ? 846:550,.318,.48); break
        case 'fire':
          voice(0,'breath',b ? 880:340,1.14,.63)
          for(let i=0;i<10;i++) voice(.05+i*.098+.03*noise(),'paper',4300,.04,.15+.1*noise())
          break
        case 'event': line(b ? [53,60,64]:[57,62,65],[0,.09,.135],.6,.74); break
        case 'promote': line([62,69,76,81],[0,.09,.22,.27],.65,.69); break
        default: {
          const luck = Number(id.slice(-1))
          rustle(0,.17,.76)
          for (let i=0;i<=luck;i++) voice(.15+i*.021,ring,hz([62,69,76,81][i]),.36,.74/(i+1)**.52)
          strike(.49,375,.13,.43)
        }
      }
    }
    if (roots) song()
    else effect()

    // 音量差だけで案を選ばないように、同じ区分には同じ実効値目標とピーク上限を使う。
    let power = 0, peak = 0
    for (const s of out) { power += s*s; peak = Math.max(peak,Math.abs(s)) }
    const rms = roots ? .113 : seconds >= 1.5 ? .105 : .123
    const scale = Math.min(.77/peak,rms/Math.sqrt(power/n))
    for (let i=0;i<n;i++) out[i] *= scale
    return out
  }

  function wav(samples) {
    const data = new ArrayBuffer(44+2*samples.length)
    const v = new DataView(data)
    function tag(start, text) {
      for (let i=0;i<text.length;i++) v.setUint8(start+i,text.charCodeAt(i))
    }
    tag(0,'RIFF')
    v.setUint32(4,data.byteLength-8,true)
    tag(8,'WAVEfmt ')
    v.setUint32(16,16,true)
    v.setUint16(20,1,true)
    v.setUint16(22,1,true)
    v.setUint32(24,rate,true)
    v.setUint32(28,rate*2,true)
    v.setUint16(32,2,true)
    v.setUint16(34,16,true)
    tag(36,'data')
    v.setUint32(40,2*samples.length,true)
    for (let i=0;i<samples.length;i++) v.setInt16(44+2*i,Math.round(samples[i]*32767),true)
    return data
  }
  return { rate, groups, render, wav }
})()
