(function (root) {
  'use strict';

  function escape(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
    });
  }

  // Text is read in short pieces: one or two sentences at a time. A text is
  // cut into sentences (never inside brackets), and two short sentences go
  // together; a long one stands alone.
  function sentences(text) {
    const out = [];
    let depth = 0, start = 0;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if ('（(「『“'.indexOf(ch) >= 0) depth += 1;
      else if ('）)」』”'.indexOf(ch) >= 0) depth = Math.max(0, depth - 1);
      else if (depth === 0 && (ch === '。' || ((ch === '.' || ch === '?' || ch === '!') && text[i + 1] === ' ' && /[A-Z“"(]/.test(text[i + 2] || '')))) {
        out.push(text.slice(start, i + 1).trim()); start = i + 1;
      }
    }
    if (text.slice(start).trim()) out.push(text.slice(start).trim());
    return out;
  }
  function pieces(text) {
    const list = sentences(String(text)), out = [];
    const long = function (s) { return /[ぁ-んァ-ヶ一-龠]/.test(s) ? s.length > 90 : s.length > 220; };
    for (let i = 0; i < list.length; i += 1) {
      const pair = list[i] + (/[ぁ-んァ-ヶ一-龠]/.test(list[i]) ? '' : ' ') + (list[i + 1] || '');
      if (i + 1 < list.length && !long(pair)) { out.push(pair); i += 1; } else out.push(list[i]);
    }
    return out;
  }

  // Each help section is a heading with paragraphs (strings) and lists (arrays).
  function help(lang) {
    const en = lang === 'en';
    const sections = en ? [
      ['What this tool shows',
        'A rotary disc tumbler lock has a row of discs that swing left and right inside the plug, and one locking bar that lies along the row at the bottom of the plug. Inserting the right key lines up all the cuts over the bar. As you start turning the key, the bar moves into the cuts and the plug can turn.',
        ['How a disc works: one disc as a solid you can turn, the names of its parts, how a left and a right disc swing, and four discs with their spacers and rods over the locking bar',
          'Open with a key: put a key in, watch the discs swing, and turn the plug',
          'In “Open with tools,” compare the pick and wrench, see how the cuts line up, then try the simulator. You can also compare three forms of forced entry',
          'How many keys? Compare the number of keys when one or both edges can be cut',
          'Learn: explore the parts, the tools and other types of locks in 18 cards',
          'Quiz: answer 20 questions and revisit the matching cards']],
      ['Words',
        ['Disc: a C-shaped plate in the plug. It swings about the pivot rod through the hole in its head. When nothing pushes it, the tumbler spring swings it to its far end',
          'Cut: the square notch in the outer edge of the lower arm of a disc. The locking bar can enter it only when it is right over the bar',
          'Plug and housing: the plug turns with the key inside a fixed housing',
          'Play: a little room for a disc to move',
          'B: the full cut that admits the bar. A and C are shallow dummy grooves before and after B. Only the tools tab lets you switch them on or off',
          'Tension: a slight turning force on the plug',
          'Trap: a half cut. It feels like B but stops the bar partway in',
          'Locking bar: a bar that lies at the bottom of the plug along the row of discs, on the boundary between the plug and the housing. While it is in the groove of the housing, the plug cannot turn. In the front view, the bar moves up into the cuts as the plug turns',
          'Tumbler spring: a wire from the head of a disc that presses on the wall of the plug. It sets where the disc rests with no key',
          'Spacer: a thin plate between two discs',
          'Backup pin: a round rod that runs under the key. The lower arm of each disc is scooped out to clear it',
          'Pivot rod: the rod through the heads of the discs. There is one for the left discs and one for the right discs',
          'Shear line: the boundary between the plug and the housing (purple dashes)',
          'Left and right discs: each disc reads only one edge of the key, the left edge or the right edge (blue = left, orange = right)',
          'Step: the depth of a cut on the key, from 0 to 4. A larger step is a deeper cut, that is, a lower bitting']],
      ['Controls',
        ['3D models in “How a disc works”: drag or use the arrow keys to change the view. Home restores the original view.',
          'Four discs: the entrance starts on the right in 3D and is on the left in the nine-disc side view. Disc 1 is closest to the entrance in both. Select “Turn key” to try a key and “Turn back” to reverse the turn. The wrong key stops at disc 3. Change the view to inspect the contact point inside the red circle.',
          'Key: drag the key in the view from the bar side left or right. “Insert key” moves it too. With the keyboard, select the key in the drawing and use the left and right arrow keys (Home and End for the ends)',
          'Plug: when the key is all the way in and the plug can turn, “Turn the plug” turns it by 90°. Press “Turn back” before pulling the key out. With the bar fitted and a key that does not fit all the way in, the button still works: the plug turns a little until the bar meets the lower edge of a disc, then comes back',
          'Numbered circles: the front view shows that disc',
          'Side & bar side and Front: below 1024px wide, the switch above the drawing chooses the view. From 1024px both are shown side by side',
          'Locking bar: With | Without: takes the bar out of the model. Without it, any key all the way in turns the plug',
          'Make your own key: choose 0, left 1 to 4, or right 1 to 4 for each of the nine places',
          '① Drag a 3D view or use the arrow keys to rotate it. In “Picking,” switch “Show wrench” on and off to compare the front views of the horizontal keyway. This also changes the front view in the simulator and keeps the discs in place',
          '② In a pin tumbler lock, the gap between the two pins in each pair lines up with the shear line. In this model, the cuts in the nine discs gradually line up over the bar',
          '③ Compare the cuts. In ④, choose “Watch demo” before applying tension. Pause and select a disc to continue by hand. Choose “Replay” to watch again',
          'Look above the controls for the next action. Expand “Line up all nine discs” to see the full sequence. Choose Top to move the pick above and check the cuts below. In Side, move the pick in the lower drawing. A blue frame marks the selected disc. Brown dashes mean unverified and green means confirmed. Release to push once, or drag back to cancel. In “Settings,” “Hints” toggles the directions and magenta markers. With reduced motion enabled, the plug skips the animation and goes straight to its final position',
          'In “Forced entry,” choose a tool in step 1. In step 3, select “Bar” or “Groove wall” if using the drill. For all three tools, drag the tool right in the side view, then drag the magenta dot along the arc in the front view. When it stops, release and drag again',
          'Use the button below the drawings to advance one stage at a time. “Reset motion” returns to the start. For the hole saw or drill, choose “Compare before and after” to open a separate comparison. Drag the tool at the bottom of that comparison left or right',
          'How many keys? Find where the C-shaped disc touches the key. Choose the depths and edges. In step 4, try 8 discs. The empty ninth slot accepts every depth. Open “Explore further” to compare a wide cut with two deep cuts and group depths by slot. Below the settings, each group has its own left disc. Switch depths within one group to see how the bar fits the same opening at different angles',
          'Learn and Quiz: after a wrong answer, try again or move on. Use the return link on a review card to resume the quiz',
          'Privacy: only language and theme preferences are saved in this browser. The model and quiz run locally. Reloading clears your changes and answers',
          'Help: press Esc to close'],
        'Rules of this model: Each push reduces the depth by one, from 5 to 0. Releasing tension resets all nine discs to 5. You cannot release tension while the plug is turned; turn it back first. A push while the plug is stopped turns it back before the disc moves. You cannot reset a single disc. Text describes the play at B. The bar tips when three discs reach B. With Some traps, two A grooves are replaced by cuts half as deep as B. Until the first turn stops the plug, the side view shows no green marks for cuts at B.'],
      ['What the model leaves out',
        'This is a fictional lock with nine discs. The sizes and the angles are teaching values, not those of a real product. The order of left and right discs and the key are made up for this model. Each disc is drawn swinging by 3° for each step of the key; the real angle is different. The shapes of the discs and the bar follow the structure of the real parts, but the sizes are those of the model. The 90° of the turn is one example. The force of the springs and friction are not calculated. The model omits product names, real key codes, disassembly instructions, tool dimensions and practice methods for opening specific locks.']
    ] : [
      ['このツールでわかること',
        'ロータリーディスクタンブラー錠は、内筒の中で左右に振れるディスクの列と、列に沿って内筒の下に横たわる1本のロッキングバーでできた錠前です。合う鍵を奥まで入れると、切り欠きがバーの真上にそろいます。鍵を回し始めると、バーが切り欠きに入り、内筒が回ります。',
        ['ディスクのしくみ：ディスク1枚の立体を回して見て、部分の名前、左右のディスクの振れ方、4枚と仕切板・回転軸の棒・ロッキングバーの関係を確かめる',
          '鍵で開ける：鍵を入れ、ディスクが振れる様子を見て、内筒を回す',
          '「道具で開ける」では、ピックとレンチを見比べ、切り欠きがそろう様子を確かめてから、シミュレーターで試す。破錠の例も比べる',
          '鍵違いを数える：左右の縁を選べるときと片側だけのときで鍵の種類を比べる',
          '座学：18枚のカードで部品の働きやほかの錠前との違いを確かめる',
          '確認問題：20問を解き、関連するカードで復習する']],
      ['言葉',
        ['ディスク：内筒の中のC字の板。頭の穴を通る回転軸のまわりに振れる。押すものがないと、タンブラーバネで端まで振れる',
          '切り欠き：下の腕の外側の四角いくぼみ。バーの真上に来たときだけ、ロッキングバーが入り込める',
          '内筒と外筒：鍵と一緒に回る筒が内筒。その周りにある動かない筒が外筒',
          '遊び：ディスクをわずかに動かせる余裕',
          'B溝：バーが中に入れる本物の切り欠き',
          'ダミーの溝：B溝の手前のA溝と、その先のC溝。どちらも浅い。「道具で開ける」で有無を切り替える',
          'テンション：内筒を回そうとする力',
          'トラップ：本物と似た手応えの半切り欠き。バーが途中で止まる',
          'ロッキングバー：内筒の下で、ディスクの列に沿って内筒と外筒の境目に横たわる棒。外筒の溝に入っている間、内筒は回らない。正面図では、内筒を回すとバーが下から切り欠きに入る',
          'タンブラーバネ：ディスクの頭から出て内筒の壁を押す針金。鍵がないときの位置を決める',
          '仕切板：ディスクとディスクの間の薄い板',
          'バックアップピン：鍵の下を通る丸い棒。ディスクの下の腕はこれを避けてえぐれている',
          '回転軸：ディスクの頭を通る棒。左のディスク用と右のディスク用がある',
          'シアライン：内筒と外筒の境目（紫の点線）',
          '左のディスクと右のディスク：各ディスクは鍵の左の縁か右の縁の一方だけを読む（青＝左、橙＝右）',
          '段差：鍵の刻みの深さ（0から4）。数が大きいほど深く削る（鍵山が低い）']],
      ['動かし方',
        ['「ディスクのしくみ」の立体：ドラッグか矢印キーで視点を変える。Homeキーで最初の視点に戻す',
          '4枚の立体：最初の視点では入口が右、9枚の側面図では左。どちらも入口に近い順に1番から数える。「鍵を回す」で試し、「鍵を戻す」で逆に回す。合わない鍵は3番で止まる。止まったまま視点を変えて、赤い丸のところを観察できる',
          '鍵：バーの側から見た図の鍵を左右にドラッグする。「鍵を入れる」でも動く。キーボードでは図の鍵を選び、左右の矢印キーで動かす（HomeとEndで端へ）',
          '内筒：鍵を奥まで入れて回せるとき、「内筒を回す」で90°回る。鍵を抜く前に「元に戻す」を押す。ロッキングバーありで合わない鍵を奥まで入れたときも押せて、内筒はバーがディスクの下端に当たるところまで少し回り、元に戻る',
          '番号の丸：正面から見た図がそのディスクに替わる',
          '真横とバー側｜正面から：幅1024px未満では、図の上の切り替えで図を選ぶ。幅1024px以上では2つの図を並べて出す',
          'ロッキングバー：あり｜なし：模型からバーを外す。なしでは、奥まで入れたどの鍵でも内筒が回る',
          '自分で鍵を作る：9か所それぞれで、0、左の1から4、右の1から4のどれかを選ぶ',
          '① 立体図はドラッグか矢印キーで回せる。「ピッキング」の正面図で「レンチを表示」をONとOFFに切り替え、横長の鍵穴を見比べる。実験の正面図も切り替わる。ディスクの位置は変わらない',
          '② ピンタンブラー錠では上下のピンの切れ目がシアラインにそろう。この模型では、9枚のディスクの切り欠きが少しずつバーの真上にそろう',
          '③で溝を見比べ、④で実験する。テンションをかける前に「自動で見る」を押すと、見本を再生できる。一時停止して番号を選ぶと手動に戻る。開いたあとは「もう一度」で再生できる',
          '操作ボタンの上に次の操作が出る。「9枚をそろえるには」を開くと、手順全体を読める。「真上」では上段でピックを動かし、下段で切り欠きの並びを見る。「真横」では下段でピックを動かす。青い枠は選択中、茶色の破線は手応えあり、緑は整列を確認した印。離すと1段、離す前に元の位置に戻すと取り消せる。「実験の設定」の「ヒント」で手順と赤紫の印をまとめて切り替える。OSの「動きを減らす」がオンのときは、内筒の回転の途中を省く',
          '「破錠」の①で道具を選ぶ。ドリルの場合は③で「バー」か「外筒の溝の壁」を選ぶ。どの道具も、断面図の道具を右にドラッグし、正面図の赤紫の丸を弧に沿って動かす。途中で止まったら、いったん離してもう一度ドラッグする',
          '図の下のボタンでも順に進める。「動きを戻す」で最初に戻る。ホールソーとドリルは「損傷前後の比較図を見る」を押すと、別の図が開く。比較図では下段の道具を左右にドラッグする',
          '鍵違いを数える：C字のディスクが鍵のどちらの縁に当たるかを図で確認する。段差の数と刻む縁を選び、④でディスクを8枚にしてみよう。空の9番はどの段差でも通る。「発展」では、広い切り欠きと2つの深い切り欠きを図で比べ、部屋ごとに段差をまとめて数える。設定の下には、組ごとに異なる左のディスクの候補が並ぶ。同じ組の中で段差を切り替えて、ディスクの傾きが変わっても同じ切り欠きにバーが入ることを確かめよう',
          '座学と確認問題：間違えたら、ヒントを読んで選び直すか次に進む。カードで復習したら問題番号のリンクで戻る',
          '保存するのは言語と配色の設定だけです。模型の操作や解答は外部に送らず、ページを読み込むたびにリセットします',
          'ヘルプ：Escキーで閉じる'],
        'この模型の決まり：1段押すと深さが5から1ずつ減り、0で止まります。テンションを切ると9枚とも深さ5に戻ります。内筒を回している間はテンションを切れないので、先に内筒を戻します。止まった内筒のまま1段押すと、内筒が戻ってからディスクが動きます。1枚だけを戻すことはできません。B溝の遊びは文で示し、3枚がB溝にそろうとバーが傾きます。「トラップ数枚」では2枚のA溝が、B溝の半分の深さの半切り欠きに替わります。最初に回して止まるまでは、真横の図でB溝の緑の印を出しません。'],
      ['扱わないこと',
        '9枚のディスクを持つ架空の錠前です。寸法と角度は教材上の値で、実在の製品のものではありません。左右の並びと鍵は、この模型のために決めたものです。ディスクの振れは、鍵の段差1段につき3°で描いています。実物の角度とは違います。ディスクとバーの形は実物の構造に合わせましたが、寸法は模型の値です。回る角度の90°は一例です。ばねの力と摩擦は計算していません。製品名、実物の鍵の値、分解の手順、道具の寸法、特定の錠前の開け方の練習法は扱いません。']
    ];
    return '<div class="help-sections">' + sections.map(function (section) {
      return '<section><h3>' + escape(section[0]) + '</h3>' + section.slice(1).map(function (part) {
        if (Array.isArray(part)) return '<ul>' + part.map(function (item) { return '<li>' + pieces(item).map(escape).join(en ? ' <br>' : '<br>') + '</li>'; }).join('') + '</ul>';
        return pieces(part).map(function (piece) { return '<p>' + escape(piece) + '</p>'; }).join('');
      }).join('') + '</section>';
    }).join('') + '</div>';
  }

  function pad(value) { return String(value).padStart(2, '0'); }
  function breakable(value) { return value.split('|').map(escape).join('<wbr>'); }

  // Heading, drawing, paragraphs, image description, table, note.
  const cards = {
    ja: [
      ['ピンタンブラー錠の|おさらい', 'pins',
        ['鍵と一緒に回る筒が内筒、その外側が外筒です。2つの筒の境目をシアラインと呼びます。',
          'ピンタンブラー錠では、上下に重なる2本のピンが1組です。ピンが境目をまたぐと、内筒は回りません。合う鍵で持ち上げると、どの組でもピンの切れ目が境目にそろいます。'],
        '左は2組目の上ピンが境目をまたぎ、右は5組のピンの切れ目がすべて境目にそろう', null, ''],
      ['C字のディスクを|支える部品', 'parts',
        ['平たい鍵がC字の口を通ると、鍵の縁がディスクを押します。ディスクは頭の穴を通る回転軸の棒を中心に振れます。',
          '頭から伸びる針金がタンブラーバネです。鍵を抜くと、このバネがディスクを元の位置に戻します。'],
        'C字のディスクの頭にある回転軸とタンブラーバネ',
        ['ディスクの周りにある部品', ['部品', '位置と働き'], [
          ['仕切板', '隣り合うディスクの間を仕切る板'],
          ['バックアップピン', '鍵の下を通る棒'],
          ['ロッキングバー', '内筒の下を手前から奥まで延び、回転を止める棒'],
          ['コイルバネ', 'バーを外筒の溝へ押すバネ']
        ]], ''],
      ['鍵を抜くと、|ディスクはどちらへ？', 'spring',
        ['鍵を差す側から見た図です。C字の口と反対の側を「背」と呼びます。左のディスクは鍵の左の縁を、右のディスクは右の縁を読みます。',
          '鍵を差すと、鍵の縁が背を外側へ押します。鍵を抜くと、内筒の壁を押しているタンブラーバネの働きで、背が鍵穴の中央へ戻ります。',
          '頭の回転軸を中心に、左のディスクは反時計回りに振れて背が右へ、右のディスクは時計回りに振れて背が左へ動きます。'],
        '鍵を抜いたときの動き。青い左のディスクの背は右へ、橙の右のディスクの背は左へ戻る。',
        null, '点線は鍵を差したときの位置です。赤紫の針金がタンブラーバネです。バーを押すコイルバネとは別の部品です。'],
      ['1本のバーが|内筒を止める', 'bar',
        ['青緑のロッキングバーはシリンダーの中にあります。内筒の回転を止める部品です。',
          'バーは内筒と外筒の境目に沿って、手前から奥まで延びています。下の部分が外筒の溝に入っている間は、内筒が回りません。',
          'バーは9枚のディスクにまたがっています。8枚の切り欠きがそろっても、残り1枚の縁に当たると、バーは外筒の溝から抜け出せません。'],
        '鍵Aを差すと、9枚の下を通るバーが5番のディスクに当たる', null,
        '「鍵で開ける」で鍵Aを奥まで入れ、5番を見てください。鍵Bではそろい、鍵Cでは鍵Aと逆の側にずれます。'],
      ['どの段差で|切り欠きがそろう？', 'steps',
        ['点線は鍵を差す前、青い板は合う鍵を差した後です。赤紫の丸は、バーの真上にそろった切り欠きです。',
          '番号は入口から数えた板の位置です。段差は、その板に合う鍵の刻みの深さです。段差は0から4まであり、切り欠きの位置が違います。段差0の板は、刻んでいない鍵の縁で15°振れます。段差4の板は、深く削った縁で3°振れるだけで同じ位置にそろいます。'],
        '鍵を差すと、段差0の板は15°、段差4の板は3°振れて、切り欠きがバーの真上にそろう', null,
        '「鍵で開ける」で鍵Bを差し、7番（深さ0、左図）と8番（深さ4、右図）を正面から見比べてください。'],
      ['左右のどちらの縁を|読む？', 'sides',
        ['左のディスクは鍵の左の縁だけを、右のディスクは右の縁だけを読みます。入口からたどると、2番と3番はどちらも右です。左右交互とは限りません。',
          '狭い鍵穴からのぞいても、奥のディスクは手前のディスクに隠れます。「鍵で開ける」で、バーの側から9枚の並びを確かめてください。'],
        '入口から順に左、右、右、左、左、右、左、左、右の9枚', null, ''],
      ['鍵を回すと|バーを押すのは？', 'cam',
        ['外筒の下にある溝は、底に向かって狭くなる逆ハの字（V字）です。合う鍵を奥まで入れただけでは、バーの先はまだこの溝の中です。',
          '鍵を回し始めると、バーの先が溝の斜面を滑り、内筒の中心へ押されます。バーが9枚の切り欠きに入ると、外筒の溝から抜けて、内筒がそのまま回ります。'],
        '斜面に沿ってバーがディスクの切り欠きへ押されるところ', null,
        '紫の点線は内筒と外筒の境目です。「鍵で開ける」で鍵Bを回し、バーの先がこの線の内側に移る様子を見てください。'],
      ['深いB溝と|浅いA溝・C溝', '',
        ['切り欠きがB溝です。そばにあるA溝とC溝は、浅いダミーの溝です。浅い溝でもバーの先が少し入るので、手応えだけで本物を見分けにくくなります。'],
        '', ['ダミーの溝を「全部」にしたとき', ['段差', 'A溝', 'B溝', 'C溝'], [
          ['0・1', 'あり', 'あり', 'なし'], ['2・3', 'あり', 'あり', 'あり'], ['4', 'なし', 'あり', 'あり']
        ]], '「全部」でも、3つの溝がそろうのは段差2と3だけです。'],
      ['切り欠きに見える|浅いくぼみ', '',
        ['幅が同じ切り欠きでも、深さが足りないとバーは途中で止まります。この浅いくぼみが半切り欠き（偽の切り欠き）です。これを持つディスクをトラップタンブラーと呼びます。'],
        '', ['切り欠きの形の例', ['種類', '形の違い'], [
          ['深くて広い切り欠き', '角度が少し違っても、同じ切り欠きにバーが入る'],
          ['深い切り欠きが2つ', '角度によって、どちらか一方にバーが入る'],
          ['ダミーの溝', 'A溝やC溝は浅く、バーが途中で止まる'],
          ['半切り欠き', '本物と同じ幅でも浅い']
        ]], '「鍵違いを数える」の発展で、最初の2例を図で比べられます。「道具で開ける」の「トラップ数枚」では、2枚のA溝の位置に半切り欠きがあります。この模型では、半切り欠きの深さはB溝の半分です。'],
      ['手応えと|バーの動き', 'grooves',
        ['内筒を回そうとする力をかけることを、テンションをかけるといいます。「道具で開ける」でダミーの溝を「全部」にしてから、テンションをかけます。',
          'ディスクを押してフッと軽くなるところがA溝です。もう1段押すとB溝に移り、少し動かせる余裕（遊び）が出ます。この模型では、3枚がB溝にそろうとバーが傾き始めます。',
          '段差4にはA溝がありません。あとでこのディスクを押すときは、1回でB溝です。さらに押すとC溝まで行き過ぎます。'],
        'B溝は深く、その両側にあるA溝とC溝は浅い', null,
        '図は3つの溝を分けて、深さを比べています。正面から見ると、左のディスクと右のディスクで溝の並びが逆になります。茶色の点線はB溝の底の位置です。この模型ではテンションを切ると、9枚とも最初の位置に戻ります。'],
      ['音から|何番かを数える', 'clicks',
        ['鍵穴の中が見えないとき、ディスクに細い道具（ピック）が触れる「パチパチ」という音が位置の手がかりになります。',
          'この模型で、奥から手前へ1枚につき1回鳴ると考えてみましょう。最初は奥の9番、2回目は8番、3回目は7番です。番号は入口から、音は奥から数える点に気をつけてください。'],
        '奥から手前へ、9番から1番の順にディスクをたどる図', null, '図で数える例です。音は鳴りません。'],
      ['錠前を壊す方法と|硬い板の役目', '',
        ['錠前を壊して開けることを破錠（はじょう）といいます。ピッキングではディスクを動かしますが、破錠では錠前の部品に力を加えたり、削ったりします。'],
        '', ['道具による違い', ['道具', '何をするか'], [
          ['強制回転具', '内筒を強くひねる'],
          ['ホールソー', '金属を輪の形に削る'],
          ['ドリル', '穴を開ける']
        ]], 'ドリルが進むのを防ぐために、とても硬い板（超硬板）を入れた錠前もあります。'],
      ['なぜ5分と10分で|分けるの？', '',
        ['錠前に表示される「耐かぎ穴壊し性能」は、決められた条件で鍵穴を壊して開ける試験の結果です。耐ピッキング性能は別の項目です。'],
        '', ['耐かぎ穴壊し性能の表示', ['表示', '試験結果の区分'], [
          ['5分未満', '5分に届かない'],
          ['5分以上', '5分から10分未満'],
          ['10分以上', '10分以上']
        ]], '実際に侵入を防げる時間を保証する表示ではありません。'],
      ['1か所で|何通り選べる？', 'edges',
        ['鍵の刻み方の違いを鍵違いといいます。図は3本の鍵の5番目の刻みを拡大しています。段差1から4では、左を削るか右を削るかで、異なる形の鍵ができます。合わせて2×4＝8通りです。',
          '段差0は両方の縁を削りません。左のディスクでも右のディスクでも鍵は同じ形です。これを1通りだけ足して、1か所で9通りです。'],
        '5番目の刻みだけを変えた3本の鍵。左を削る、どちらも削らない、右を削る例', null,
        '段差0を左右で2回数えたら、重複した1通りを引きます。2×5−1＝9です。'],
      ['模型の計算と|公表された数', '',
        ['どの位置でも9通りから自由に選べるとします。2か所なら9×9＝81通りです。9か所なら9を9個並べて掛けます。'],
        '', ['段差を5種類にした模型の理論値', ['選べる側', '9枚分の鍵違い数'], [
          ['片側だけ', '5⁹＝1,953,125通り'],
          ['左右', '9⁹＝387,420,489通り']
        ]], 'ある製品の理論上の鍵違い数は約1億5千万通りです。出典はメーカーの製品紹介「シリンダーの種類」の「ロータリーシリンダー」欄です。この欄では、どの組み合わせを数えたかまでは公表されていません。鍵違いの数だけで防犯性能は比べられません。'],
      ['「ディスク」は|どんな部品？', '',
        ['この教材では、C字のディスクが軸を中心に振れる錠前をロータリーディスクタンブラー錠と呼びます。「ロータリー」は回転を表します。'],
        '', ['英語のdisc tumblerが指す部品の例', ['部品', '動き'], [
          ['板', '上下に動く'], ['円盤', '鍵の軸の周りを回る']
        ]], '資料によって、同じ英語が違う部品を指すことがあります。図で部品の形と動きを確かめましょう。'],
      ['ほかの錠前と|比べる', '',
        ['まず、鍵で動く部品に注目してください。次に、内筒を止めるのも同じ部品かどうか、4つの錠前を比べてみましょう。'],
        '', ['4つの問いで比べる', ['動く部品', '動く方向', '内筒を止める部品', '開く条件'], [
          ['ピンタンブラー錠', '上下のピン', '上下', '境目をまたぐピン', 'ピンの切れ目が境目にそろう'],
          ['ディスクディテイナー錠', '円盤', '鍵の軸の周りに回転', 'サイドバー', '円盤の切り欠きが一列にそろう'],
          ['ディスクタンブラー錠', '板', '上下', '外筒の溝に出た板の端', 'すべての板が内筒の中に収まる'],
          ['ロータリーディスクタンブラー錠', 'C字のディスク', '左右に振れる', 'ロッキングバー', 'ディスクの切り欠きが一列にそろう']
        ]], 'マスターキーの教材では、ピンの切れ目が複数あると、なぜ別の鍵でも開くのかを確かめられます。'],
      ['円盤が回る|錠前もある', 'detainer',
        ['ディスクディテイナー錠では、鍵が円盤そのものを回します。円盤の外周の切り欠きが一列にそろうと、内筒を止めていた棒（サイドバー）が切り欠きに入ります。',
          'C字のディスクが振れる錠前でも、円盤が回る錠前でも、すべての切り欠きに1本のバーが入ると、内筒が回ります。'],
        '鍵の軸の周りを円盤が回り、切り欠きにサイドバーが入るところ', null,
        '次の教材で、円盤の外周とサイドバーの動きを見比べてください。']
    ],
    en: [
      ['A quick look at a pin tumbler lock', 'pins',
        ['The plug turns with the key. The housing surrounds it. The boundary between them is the shear line.',
          'In a pin tumbler lock, two pins sit one on top of the other. A pin across the shear line blocks the plug. The right key lifts each pair until the gap between the pins lines up with the shear line.'],
        'On the left, the second upper pin crosses the shear line. On the right, all five gaps line up with it.', null, ''],
      ['What holds a C-shaped disc?', 'parts',
        ['A flat key passes through the mouth of the C. The edge of the key pushes the disc, which swings around a pivot rod through its head.',
          'The wire at the top is the tumbler spring. It swings the disc back to its starting position when you pull the key out.'],
        'The pivot rod and the wire spring at the head of a C-shaped disc',
        ['Parts around the discs', ['Part', 'Where to look'], [
          ['Spacer', 'A thin plate between neighboring discs'],
          ['Backup pin', 'A rod under the key'],
          ['Locking bar', 'A bar that runs from front to back under the plug and blocks rotation'],
          ['Coil springs', 'Springs that press the bar into the groove in the housing']
        ]], ''],
      ['Which way does the spring move the disc?', 'spring',
        ['Look in from the keyhole. The back of the C is opposite its opening. A left disc reads the left edge of the key. A right disc reads the right edge.',
          'The key pushes the back outward. When you remove the key, the wire spring pressing against the plug wall swings the back toward the center of the keyway.',
          'Each disc pivots at the top. The left disc swings counterclockwise, moving its back to the right. The right disc swings clockwise, moving its back to the left.'],
        'When you remove the key, the back of the blue left disc moves right and the back of the orange right disc moves left.',
        null, 'The dashed outline shows the position with the key in. The magenta wire is the tumbler spring. Separate coil springs push the locking bar.'],
      ['How one bar blocks the plug', 'bar',
        ['The teal locking bar is a separate part inside the cylinder. It stops the plug from turning.',
          'It lies along the shear line, from the front of the plug to the back. As long as its lower edge sits in the groove in the housing, the plug cannot turn.',
          'One bar spans all nine discs. Even if eight cuts line up, the edge of the ninth disc can keep the bar from leaving the groove.'],
        'With key A in the plug, the bar under all nine discs meets disc 5.', null,
        'In “Open with a key,” insert key A and look at disc 5. Key B lines it up. Key C shifts it to the opposite side.'],
      ['Which depth lines up the cut?', 'steps',
        ['The dashed outline shows each disc before you insert the key. The blue disc shows it with the right key in. The magenta rings mark the cuts directly above the bar.',
          'The disc number counts from the keyhole. The step is the matching key depth. Each step from 0 to 4 places the cut in a different spot. An uncut edge swings a step 0 disc by 15°. A deeply cut edge swings a step 4 disc by just 3° to line up the cut.'],
        'Step 0 swings 15° and step 4 swings 3°. Both cuts end up over the bar.', null,
        'In “Open with a key,” insert key B. Compare discs 7 (depth 0, left) and 8 (depth 4, right) in the front view.'],
      ['Which edge does a disc read?', 'sides',
        ['A left disc reads only the left edge of the key. A right disc reads only the right edge. Count from the entrance. Discs 2 and 3 are both on the right, so the sides need not alternate.',
          'In a narrow keyway, the front discs hide the ones farther back. In “Open with a key,” look from the bar side to see all nine.'],
        'From the entrance, the discs are on the left, right, right, left, left, right, left, left and right', null, ''],
      ['What pushes the bar inward?', 'cam',
        ['The groove at the bottom of the housing narrows to a V. Even with the right key all the way in, the tip of the bar still sits in this groove.',
          'As you start to turn the key, the tip slides up a slope. The slope pushes the bar toward the center of the plug. The bar enters the nine cuts, clears the housing and lets the plug keep turning.'],
        'The sloping wall guides the bar into the cut in the disc', null,
        'The purple dashes mark the shear line. Turn key B in “Open with a key” and watch the tip move inside that line.'],
      ['Deep cut B and shallow grooves A and C', '',
        ['Groove B is the true cut. A and C are shallow dummy grooves beside it. The bar can enter a shallow groove a little, making it hard to tell the difference by feel.'],
        '', ['With all dummy grooves enabled', ['Step', 'A', 'B', 'C'], [
          ['0 or 1', 'Yes', 'Yes', 'No'], ['2 or 3', 'Yes', 'Yes', 'Yes'], ['4', 'No', 'Yes', 'Yes']
        ]], 'Even with all dummy grooves enabled, only steps 2 and 3 have all three grooves.'],
      ['When a cut is too shallow', '',
        ['A groove can look as wide as the true cut yet stop the bar partway in. This false cut is called a half cut. A disc with one is a trap tumbler.'],
        '', ['Examples of cuts', ['Type', 'Shape'], [
          ['One wide, deep cut', 'One opening accepts the bar at two nearby angles'],
          ['Two deep cuts', 'A different cut accepts the bar at each angle'],
          ['Dummy groove', 'A and C are too shallow to admit the bar fully'],
          ['Half cut', 'Full width but less depth']
        ]], 'The “How many keys?” tab illustrates the first two examples under “Explore further.” With traps enabled, two discs have half cuts in place of A. In this model each half cut is half as deep as B.'],
      ['What does the bar do as you press?', 'grooves',
        ['Tension is the turning force you apply to the plug. In “Open with tools,” enable all dummy grooves and apply tension.',
          'As you press a disc, the resistance eases at A. One more step takes it to B. You feel a little freedom to move, called play. In this model, the bar starts to tilt when three discs line up at B.',
          'A step 4 disc has no A. Set it aside until later. One press takes it to B and another goes too far, to C.'],
        'The deep cut B lies between two shallow grooves, A and C', null,
        'The three drawings compare depths. Viewed from the front, the cuts on left and right discs appear in opposite orders. The brown dashes mark the depth of cut B. Releasing tension returns all nine discs to their starting positions.'],
      ['Count clicks from the back', 'clicks',
        ['When you cannot see inside the keyway, the click of a pick touching a disc can give you a clue to its position.',
          'Imagine hearing one click per disc as you move from the back toward the entrance. The first is disc 9, the second is disc 8 and the third is disc 7. Disc numbers start at the front, but here you count clicks from the back.'],
        'The path from disc 9 at the back to disc 1 at the entrance', null,
        'Count along the drawing. This example has no audio.'],
      ['What does a hard plate protect?', '',
        ['Picking moves the discs. Forcing a lock open can damage its parts by twisting or cutting them.'],
        '', ['Three tools', ['Tool', 'Action'], [
          ['Turning tool', 'Applies torque to the plug'],
          ['Hole saw', 'Cuts a ring in the metal'],
          ['Drill', 'Bores a hole']
        ]], 'Some locks have a very hard carbide plate that can stop a drill.'],
      ['Why do lock ratings use 5 and 10 minutes?', '',
        ['In Japan, the keyway attack rating shows how long a lock resisted a destructive test under set conditions. Picking resistance has a separate rating.'],
        '', ['Keyway attack resistance', ['Label', 'Test result'], [
          ['Under 5 min', 'Less than 5 minutes'],
          ['5 min or more', 'At least 5 but less than 10 minutes'],
          ['10 min or more', 'At least 10 minutes']
        ]], 'The label cannot guarantee how long a lock will keep someone out of a home.'],
      ['How many choices at one position?', 'edges',
        ['The number of distinct key patterns is called the number of key differs. The circles magnify position 5 on each key. At steps 1 to 4, cutting the left edge gives a different key from cutting the right. That makes 2 × 4 = 8 patterns.',
          'At step 0, both edges stay uncut. The key looks the same for a left or a right disc. Add that pattern once for a total of nine.'],
        'Three keys differ only at position 5. The cut is on the left, absent, or on the right.', null,
        'If you counted step 0 on both sides, subtract the extra copy. That gives 2 × 5 − 1 = 9.'],
      ['A model count and a published figure', '',
        ['Suppose each position offers nine independent choices. Two positions give 9 × 9 = 81 patterns. For nine positions, multiply nine factors of 9.'],
        '', ['Five steps in this model', ['Edges available', 'Patterns for nine discs'], [
          ['One edge', '5⁹ = 1,953,125'],
          ['Either edge', '9⁹ = 387,420,489']
        ]], 'A manufacturer reports about 150 million theoretical key differs in the “Rotary cylinder” section of its Japanese product guide “Types of cylinders.” That section gives the total but leaves the counting rules unpublished. Key counts alone cannot tell you which lock resists attack better.'],
      ['What does “disc” mean?', '',
        ['Here, a rotary disc tumbler lock has C-shaped discs that swing around pivots. “Rotary” refers to that turning motion.'],
        '', ['Two uses of “disc tumbler” in English', ['Part', 'Motion'], [
          ['Flat wafer', 'Slides up or down'], ['Round disc', 'Turns around the axis of the key']
        ]], 'Different sources use the same name for different parts. Check the shape and motion in the drawing.'],
      ['Compare four locks', '',
        ['First look at the part the key moves. Does that same part also block the plug? Compare the four designs.'],
        '', ['Four questions for each lock', ['What moves?', 'Which way?', 'What blocks the plug?', 'What allows it to turn?'], [
          ['Pin tumbler lock', 'Upper and lower pins', 'Up and down', 'A pin across the shear line', 'All pin gaps line up at the shear line'],
          ['Disc detainer lock', 'Round discs', 'Around the axis of the key', 'A sidebar', 'All the cuts form one row'],
          ['Wafer tumbler lock', 'Flat wafers', 'Up and down', 'A wafer end in a housing groove', 'All the wafers fit inside the plug'],
          ['Rotary disc tumbler lock', 'C-shaped discs', 'Swing left or right', 'A locking bar', 'All the cuts form one row']
        ]], 'In the master key lesson, see why extra gaps in the pin stacks can let different keys open the same lock.'],
      ['A lock with round discs', 'detainer',
        ['In a disc detainer lock, the key turns the round discs themselves. When the cuts around their rims form one row, the sidebar that blocks the plug moves into the cuts.',
          'One lock uses swinging C-shaped discs and the other uses rotating round discs. In both, one bar must enter all the cuts before the plug can turn freely.'],
        'Round discs turn around the key axis to let the sidebar into their cuts', null,
        'Open the next lesson and watch how the rims of the discs and the sidebar move.']
    ]
  };

  const groups = {
    ja: [
      ['錠前の作り', '鍵を入れたときと、回し始めたときに、どの部品が動くでしょうか。', 7],
      ['道具で開ける・壊す', '手応えの違いと、壊れにくくする工夫を見ていきます。', 6],
      ['鍵違いと名前', '鍵の形を数えてから、ほかの錠前と比べましょう。', 4],
      ['発展', '今度は、鍵の周りを円盤が回る仕組みです。', 1]
    ],
    en: [
      ['Inside the lock', 'What moves when you insert a key? What moves when you start to turn it?', 7],
      ['Tools and damage', 'Explore what you can feel and how a lock can resist damage.', 6],
      ['Key differs and names', 'Count the patterns, then compare the designs.', 4],
      ['Going further', 'See how round discs turn around a key.', 1]
    ]
  };

  const others = [
    ['https://ipusiron.github.io/pin-tumbler-explorer/', 'Day133 Pin Tumbler Explorer'],
    ['https://ipusiron.github.io/disc-detainer-explorer/', 'Day134 Disc Detainer Explorer'],
    ['https://ipusiron.github.io/wafer-tumbler-explorer/', 'Day135 Wafer Tumbler Explorer'],
    ['https://ipusiron.github.io/master-keying-explorer/', 'Day136 Master Keying Explorer']
  ];
  const sources = [
    ['', 'IPUSIRON『ハッカーの学校 鍵開けの教科書』（データハウス）', 'IPUSIRON, Hacker no Gakko: Kagiake no Kyokasho (Data House, in Japanese)'],
    ['https://patents.google.com/patent/JP6282399B2/ja', '特許JP6282399B2「ロータリーディスクタンブラー錠」', 'Patent JP6282399B2, Rotary disc tumbler lock'],
    ['https://www.npa.go.jp/safetylife/seianki26/theme_b/b_b_1_main.html', '警察庁「住まいる防犯110番」防犯性能の表示', 'National Police Agency of Japan, Security ratings for locks'],
    ['https://www.npa.go.jp/laws/notification/seian/seiki/tokkaihoubouhanseinouhyouji.pdf', '警察庁「指定建物錠の防犯性能の表示」に関する通達（PDF）', 'National Police Agency of Japan, Guidance on security ratings (PDF)'],
    ['https://www.npa.go.jp/comment/result/seianki3/pckokuji.pdf', '国家公安委員会「指定建物錠の防犯性能の表示に関する基準」告示の試案（PDF）', 'National Public Safety Commission of Japan, Draft notice on security ratings (PDF)']
  ];

  function external(url, label, action) {
    const icon = '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M8 4H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4M11 2h7v7M18 2 9 11"/></svg>';
    const body = action
      ? '<span lang="en">' + escape(label) + '</span><span class="tool-action">' + escape(action) + icon + '</span>'
      : escape(label);
    return '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + body + '</a>';
  }
  function table(data, compare) {
    const [caption, head, rows] = data;
    const start = '<div class="table-wrap"><table class="card-table"><caption>' + escape(caption) + '</caption>';
    const end = '</table></div>';
    // Two columns keep the four questions readable on a phone.
    if (compare) return start + rows.map(([name, ...values]) =>
      '<tbody><tr><th colspan="2" scope="rowgroup">' + escape(name) + '</th></tr>' +
      head.map((label, i) => '<tr><th scope="row">' + escape(label) + '</th><td>' + escape(values[i]) + '</td></tr>').join('') +
      '</tbody>').join('') + end;
    return start + '<thead><tr>' + head.map(cell => '<th scope="col">' + escape(cell) + '</th>').join('') + '</tr></thead>' +
      '<tbody>' + rows.map(([label, ...cells]) =>
        '<tr><th scope="row">' + escape(label) + '</th>' + cells.map(cell => '<td>' + escape(cell) + '</td>').join('') + '</tr>'
      ).join('') + '</tbody>' + end;
  }

  function doorContext(en) {
    const alt = en ? 'The cylinder extends through the face of the door. The deadbolt projects from the edge into the strike plate in the frame.'
      : '扉の表面にシリンダーがあります。扉の端から出たかんぬきの先が、枠にある受け金具の穴に入っています。';
    return '<h4>' + (en ? 'Locked door from above' : '施錠した扉を上から見る') + '</h4>' +
      '<svg class="theory-svg" data-example="door" role="img" aria-label="' + escape(alt) + '"></svg>' +
      '<p>' + (en ? 'The brass-colored deadbolt holds the door shut. Its tip sits in the opening in the strike plate. The two “Entry” marks point to the same keyhole, at the bottom of the cylinder here and on the left in the next drawing.'
        : '扉を枠に留めるのは金色の閂（かんぬき）です。先端が枠の受け金具に入っています。2つの図の「入口」は同じ鍵穴です。上の図ではシリンダーの下端、次の図では左端にあります。') + '</p>' +
      '<p>' + (en ? 'The key experiment shows the plug turning. A box inside the door, called the lock case, houses the parts that turn this rotation into movement of the deadbolt. The model leaves those parts out.'
        : '「鍵で開ける」で動きを追うのは、内筒が回るところまでです。扉の中に収める箱を「錠ケース」と呼びます。この中で、内筒の回転をかんぬきの動きに変える部分は省いています。') + '</p>' +
      '<h4>' + (en ? 'Inside the cylinder from the side' : 'シリンダーの中を横から見る') + '</h4>';
  }

  function ratingContext(en) {
    // The published survey groups responses by interval. Show cumulative
    // shares in tenths of a percent, separate from the lock test results.
    const withinFive = 171 + 514;
    const withinTen = withinFive + 229;
    const row = (minutes,tenths) => '<div class="survey-row"><span>' +
      (en ? 'By ' + minutes + ' min' : minutes + '分以内') + '</span>' +
      '<meter aria-hidden="true" min="0" max="1000" value="' + tenths + '"></meter>' +
      '<b>' + (tenths / 10).toFixed(1) + '%</b></div>';
    return '<figure class="time-survey"><figcaption>' +
      (en ? 'When would burglars give up trying to get in?' : '侵入を何分であきらめる？') +
      '</figcaption>' + row(5,withinFive) + row(10,withinTen) +
      '<p class="small">' + (en ? 'Former burglars’ answers, published by Japan’s National Police Agency. The 10-minute total includes the first 5 minutes.'
        : '警察庁「住まいる防犯110番」の図から元泥棒の回答を集計しました。10分以内には5分以内の回答も含みます。') + '</p></figure>' +
      '<p>' + (en ? 'About 7 in 10 respondents said they would give up within 5 minutes. That finding informed the 5-minute benchmark. The top rating singles out locks that lasted at least 10 minutes so buyers can compare them.'
        : '約7割が「5分以内」と答えたため、試験では5分が目安になりました。錠前を選ぶときに性能を比べやすいよう、10分以上耐えたものは別の区分にしています。') + '</p>' +
      '<p>' + (en ? 'A burglar who can choose a house may decide it is quicker to move on than to spend time on a lock that is hard to open or break.'
        : '泥棒が狙う家を選べるなら、開けにくく壊しにくい錠前に時間をかけるより、別の家を狙うほうが早いと考えるかもしれません。') + '</p>' +
      '<aside class="note"><h4>' + (en ? 'What if the burglar wants this particular home?' : '特定の家を狙っていたら？') + '</h4><p>' +
      (en ? 'If someone is willing to spend as long as it takes, even a strong lock may only buy time. That delay can give someone a chance to notice what is happening.'
        : '時間がかかってもその家に入ると決めた相手には、丈夫な錠前も時間稼ぎにしかならないことがあります。その間に、周囲の人が異変に気づく可能性があります。') + '</p></aside>';
  }

  function learning(lang) {
    const language = lang === 'en' ? 'en' : 'ja';
    const en = language === 'en';
    const cardHTML = cards[language].map(function (card, i) {
      const number = pad(i + 1);
      const tools = number === '01' ? [others[0]] : number === '17' ? others : number === '18' ? [others[1]] : [];
      return '<article class="card theory-card" id="theory-' + number + '" tabindex="-1">' +
        '<h3><span class="kicker">' + number + '</span> ' + breakable(card[0]) + '</h3>' +
        '<a class="quiz-back" id="theory-back-' + number + '" href="#panel-quiz" hidden></a>' +
        (card[1] === 'bar' ? doorContext(en) : '') +
        (card[1] ? '<svg class="theory-svg" data-example="' + escape(card[1]) + '" role="img" aria-label="' + escape(card[3]) + '"></svg>' : '') +
        card[2].flatMap(pieces).map(paragraph => '<p>' + escape(paragraph) + '</p>').join('') +
        (card[4] ? table(card[4], number === '17') : '') +
        (card[5] ? '<p class="small">' + escape(card[5]) + '</p>' : '') +
        (number === '13' ? ratingContext(en) : '') +
        (tools.length ? '<ul class="other-tools">' + tools.map(tool => '<li>' + external(tool[0], tool[1], en ? 'Open in a new tab' : '新しいタブで開く') + '</li>').join('') + '</ul>' : '') +
        '</article>';
    });
    const menu = [];
    let first = 0;
    const groupHTML = groups[language].map(function (group, i) {
      const part = cardHTML.slice(first, first + group[2]);
      const start = pad(first + 1);
      first += part.length;
      const range = part.length === 1 ? start : start + (en ? '–' : '〜') + pad(first);
      const label = range + (en ? ' ' : '　') + group[0];
      menu.push('<option value="' + (i + 1) + '">' + escape(label) + '</option>');
      return '<section class="theory-group" aria-labelledby="theory-group-' + (i + 1) + '">' +
        '<h2 tabindex="-1" id="theory-group-' + (i + 1) + '">' + escape(group[0]) + '</h2>' +
        '<p class="small">' + escape(group[1]) + '</p>' +
        '<div class="cards-grid">' + part.join('') + '</div></section>';
    }).join('');
    return '<p class="guide">' + (en ? 'Explore the lock in 18 short lessons.' : '18枚のカードで錠前の仕組みを読み解きます。') +
      '<a class="quiz-jump" href="#panel-quiz">' + (en ? 'Take the 20-question quiz' : '確認問題20問へ') + '</a></p>' +
      '<select id="lesson-menu" aria-label="' + (en ? 'Jump to a section' : '目次から選ぶ') + '">' +
      '<option disabled selected>' + (en ? 'Jump to a section' : '目次から選ぶ') + '</option>' +
      menu.join('') + '</select>' +
      groupHTML +
      '<section class="card" aria-labelledby="sources-title"><h2 id="sources-title">' + (en ? 'This model and its sources' : 'この模型と参考資料') + '</h2>' +
      '<p>' + (en ? 'This fictional model uses nine discs and one bar. The patent shows an example with two bars. Card 07 uses the same principle of a sloping groove pressing a bar inward.' : 'この架空の模型ではディスク9枚とバー1本を使います。特許にはバーが上下に2本ある例が載っています。カード07では、溝の斜面がバーを押す仕組みを参考にしました。') + '</p>' +
      '<p class="small">' + (en ? 'Card 13 follows the ratings on the National Police Agency website. The draft notice is included for background. The sources below are in Japanese.' : 'カード13の表示は警察庁「住まいる防犯110番」で確認できます。告示の試案は、基準ができるまでの参考資料です。') + '</p>' +
      '<div class="reference-links">' + sources.map(source => {
        const label = source[en ? 2 : 1];
        return source[0] ? external(source[0], label) : '<span class="reference-book">' + escape(label) + '</span>';
      }).join('') + '</div></section>';
  }

  // Prompt, choices, correct index, explanation, review card, hint.
  const quizzes = {
    ja: [
      ['ピンタンブラー錠で、|合う鍵を入れると|何が境目にそろいますか。', ['ピンの先端', '上下のピンの切れ目', 'バネの先端'], 1,
        '上下のピンの切れ目がシアラインにそろいます。境目をまたぐピンがなくなるので内筒が回ります。', 1, 'ピンは上下2本で1組です。どこで分かれるでしょうか。', 'バネが押すのは上のピンです。図の境目をまたぐピンがなくなるのは、上下のピンのどこが境目に来たときですか。'],
      ['鍵を抜くと、|C字のディスクを|元の位置に戻すのは|どの部品ですか。', ['タンブラーバネ', '仕切板', 'バックアップピン'], 0,
        '頭から伸びる針金がタンブラーバネです。鍵を差す側から見ると、鍵を抜いたとき、左のディスクの背は右へ、右のディスクの背は左へ戻ります。', 3, 'ディスクの頭にある細い針金に注目してください。', '仕切板は隣の板を隔て、ピンは鍵の下にあります。板の頭から内筒の壁まで伸びる部品を探しましょう。'],
      ['ロッキングバーは|どこにありますか。', ['鍵の上に|左右に延びている', 'ディスクの頭の穴を|貫いている', '内筒の下に|手前から奥まで|延びている'], 2,
        'バーは内筒と外筒の境目に沿って、9枚のディスクの下を通ります。', 2, '回転軸の棒と、内筒が回るのを止める棒を見分けましょう。', '頭の穴を通る棒は回転軸です。9枚の切り欠きが並ぶのは、板の上と下のどちらですか。'],
      ['鍵Aでは|5番の切り欠きだけが|ずれています。|回そうとすると|どうなりますか。', ['8枚がそろっているので|回る', 'バーが5番だけを|押し戻して回る', 'バーが5番に当たり、|途中で止まる'], 2,
        '1本のバーが9枚にまたがっています。5番の縁が邪魔をすると、バーが外筒の溝から抜け出せません。', 4, 'バーは1枚ごとに分かれているでしょうか。', '図の5番の縁を見てください。1本の棒は5番だけを飛び越えて、残り8枚に入れますか。'],
      ['段差3のディスクです。|鍵の縁が|どの深さなら|そろいますか。', ['深さ3', '深さ2', '深さ4'], 0,
        'ディスクの段差と鍵の縁の深さが同じなら、切り欠きがバーの真上に来ます。', 5, 'カード05で段差0と段差4を見てください。それぞれに合う鍵の深さはいくつですか。', '段差0には深さ0、段差4には深さ4が合います。段差3で数字が違うと、切り欠きが左右にずれます。'],
      ['合う鍵を回し始めると、|バーを内筒の中心へ|押すのはどこですか。', ['鍵の先端', '外筒の溝の斜面', 'ディスクの回転軸'], 1,
        'バーの先が斜面を滑り、9枚の切り欠きに入ります。鍵を奥まで入れた直後は、まだ外筒の溝にあります。', 7, '正面から見て、バーの先がどこに触れるか考えましょう。', '鍵と回転軸はバーの先に触れません。図でバーの先が滑る面を指でたどってください。'],
      ['3番は右のディスクです。|この位置で鍵の左の縁だけを|削ると、3番は|どうなりますか。', ['位置は変わらない', 'さらに右へ振れる', '左へ振れる'], 0,
        '3番が読むのは右の縁だけです。左の縁の深さを変えても3番は動きません。', 6, '1枚のディスクは左右両方の縁を読むでしょうか。', '3番が触れるのは鍵の右の縁だけです。左だけを削ったとき、右の縁の高さは変わりますか。'],
      ['ダミーの溝が「全部」で、|段差4のディスクに|ある溝はどれですか。', ['A溝とB溝', 'A溝とB溝とC溝', 'B溝とC溝'], 2,
        '段差4にはA溝がありません。「全部」でも、ダミーの溝の数は段差によって違います。', 8, '溝の表でいちばん下の行を確認してください。', '表の段差4の行では、A溝は「なし」です。A溝を含む組を除いてみましょう。'],
      ['「全部」で|テンションをかけ、|段差4のディスクを|最初から2回押すと、|どの溝に来ますか。', ['B溝', 'C溝', 'A溝'], 1,
        '段差4にはA溝がないので、1回目でB溝です。もう1回押すとC溝まで行き過ぎます。', 10, '1回目に来る溝を考えてから、次の1段をたどりましょう。', '段差4では最初の1回でB溝に来ます。カード10の図で、B溝の右にある溝を見てください。'],
      ['「トラップ数枚」で、|9枚ともそろったように|感じます。バーが途中で|止まる原因は何ですか。', ['半切り欠きが|浅すぎる', '切り欠きが|広すぎる', '仕切板が|足りない'], 0,
        'この模型の半切り欠きは、B溝と同じ幅でも深さは半分です。バーが途中で止まります。', 9, '見かけの幅が同じでも、バーがどこまで入るかに注目しましょう。', '幅が同じでも、浅い溝には棒の先しか入りません。溝の底とバーの先の位置を比べましょう。'],
      ['この模型で|3枚がB溝にそろったあと、|テンションを切ると|どうなりますか。', ['3枚だけB溝に残る', '9枚とも|最初の位置に戻る', '残り6枚もB溝にそろう'], 1,
        'テンションをかけている間だけ、押した位置が保たれます。切ると最初からやり直せます。', 10, 'バーが傾いたあとも、位置を保つには力が必要です。', '位置を保つ力がなくなるのは3枚だけですか。残りの6枚にもバネがあります。'],
      ['奥から手前へ|1枚につき1回、|音が鳴るとします。|9枚のうち、3回目は|何番ですか。', ['3番', '6番', '7番'], 2,
        'いちばん奥が9番です。9番、8番、7番の順なので、3回目は7番です。', 11, '番号は入口から数えます。音はどちら側から数えていますか。', '奥の9番を1回目とします。手前へ1枚ずつ、9、8、その次と数えましょう。'],
      ['超硬板に当たると|途中で止まることがあるのは|どの道具ですか。', ['ピック', 'テンションレンチ', 'ドリル'], 2,
        '超硬板はとても硬いので、穴を開けようとするドリルが途中で止まることがあります。', 12, '金属に穴を開ける道具を選んでください。', 'ピックは板を動かし、レンチは回転力をかけます。残る道具は金属にどんな作用をしますか。'],
      ['耐かぎ穴壊し性能の|「5分以上」は|何を表しますか。', ['決められた条件での|試験結果', 'どんな場合も|5分間は開かない保証', 'ピッキングの|試験結果'], 0,
        '決められた条件で鍵穴を壊して開ける試験の結果です。5分たてば誰もが侵入をあきらめるわけではありません。', 13, '表示の項目名と、時間を測った条件を確認しましょう。', '表示は鍵穴を壊す試験の記録です。試験と違う条件での時間まで保証できるでしょうか。'],
      ['段差が0・1・2の3種類で|左右を選べるとき、|鍵は1か所で|何通りですか。', ['3通り', '5通り', '6通り'], 1,
        '左の1と2、右の1と2で4通りです。刻まない0を1通りだけ足すと5通りです。', 14, '左の0と右の0で、鍵の形に違いはあるでしょうか。', '0は左右共通です。残りの1と2は左右で別々に数え、最後に0の分を足します。'],
      ['1か所が9通りです。|2か所をそれぞれ|自由に選べるなら、|何通りですか。', ['9通り', '18通り', '81通り'], 2,
        '最初の1か所をどれに決めても、次の1か所には9通りあります。9×9＝81通りです。', 15, '1か所目を固定したとき、2か所目は何通りでしょうか。', '最初の1通りに対して次は9通りです。その組が9つ並ぶと、足し算と掛け算のどちらになりますか。'],
      ['模型の9⁹通りと|製品の約1億5千万通りが|違います。|何が言えますか。', ['製品のディスクは|必ず8枚', '公称値だけでは|製品の計算条件はわからない', '製品は片側の縁だけを|使う'], 1,
        '9⁹通りはこの模型の条件で求めた数です。公表された数だけでは、製品の計算条件も、防犯性能の差もわかりません。', 15, '模型で決めた条件と、製品について公表された情報を区別しましょう。', '公表された数だけで、ディスクの枚数や左右の縁の使い方までわかるでしょうか。'],
      ['ディスクタンブラー錠で|上下に動く板の端が|外筒の溝に出ています。|何が内筒を止めますか。', ['板そのもの', 'C字のディスクの|回転軸', 'サイドバー'], 0,
        '上下に動く板の端が外筒の溝に入ると、板そのものが内筒を止めます。', 17, '比べる表で、板が上下する錠前の欄を読んでください。', '表で、上下する板の端が内筒と外筒の境目をまたぐ場所を見てください。ほかに棒が必要ですか。'],
      ['英語の資料に|disc tumblerとあります。|指す部品を見分けるには|何を確認しますか。', ['鍵の本数', '部品の形と動き', '外筒の色'], 1,
        '上下する板と回る円盤の両方を指すことがあります。図でどちらの動きか確かめます。', 16, '同じ英語が別の部品を指すことがあります。', '鍵の本数や外筒の色から、板が上下するか円盤が回るかを見分けられるでしょうか。'],
      ['C字のディスクが|振れる錠前と|円盤が回る錠前の|共通点は何ですか。', ['切り欠きがそろうと|1本の棒が入る', 'どちらも板が|上下する', 'どちらもピンの切れ目が|境目にそろう'], 0,
        'ディスクの動きは違っても、切り欠きが一列にそろうと、内筒を止めていた棒がそこに入ります。', 18, '内筒を止めていた部品がどこに入るか考えましょう。', '一方は振れ、もう一方は回ります。どちらも切り欠きが一列になると、何が入りますか。']
    ],
    en: [
      ['In a pin tumbler lock, what lines up with the shear line when the right key goes in?', ['The pin tips', 'The gaps between the upper and lower pins', 'The ends of the springs'], 1,
        'The gaps between the pins line up at the shear line. No pin crosses it, so the plug can turn.', 1, 'Think of each pair of pins. Where do they separate?', 'The spring pushes the upper pin. Look for the point between the two pins that lets them separate at the shear line.'],
      ['What returns a C-shaped disc to its starting position when you remove the key?', ['The tumbler spring', 'The spacer', 'The backup pin'], 0,
        'The wire at the top is the tumbler spring. Looking in from the keyhole, you see the back of the left disc return to the right and the back of the right disc return to the left.', 3, 'Look at the thin wire at the head of the disc.', 'The spacer separates discs. The pin sits under the key. Which part reaches from the head to the plug wall?'],
      ['Where is the locking bar?', ['Across the top of the key', 'Through the heads of the discs', 'Under the plug, from front to back'], 2,
        'The bar runs under all nine discs along the boundary between the plug and the housing.', 2, 'Distinguish the pivot rod from the bar that blocks the plug.', 'The rod through the head is the pivot. Are the nine cuts along the upper or lower edge?'],
      ['Key A misses only disc 5. What happens when you try to turn it?', ['Eight discs are enough to turn', 'The bar pushes disc 5 into line', 'The bar hits disc 5 and stops'], 2,
        'One bar spans all nine discs. The edge of disc 5 keeps the bar from clearing the groove in the housing.', 4, 'Does each disc have its own bar?', 'Look at the edge of disc 5. Can one solid bar skip it while entering the other eight cuts?'],
      ['Which key depth lines up a step 3 disc?', ['Depth 3', 'Depth 2', 'Depth 4'], 0,
        'When the key depth matches the step, the cut sits directly over the bar.', 5, 'On card 05, what key depths match steps 0 and 4?', 'Step 0 takes depth 0. Step 4 takes depth 4. A mismatch at step 3 would shift the cut to one side.'],
      ['As you start turning the right key, what pushes the bar toward the center of the plug?', ['The tip of the key', 'The slope in the housing groove', 'The pivot rod'], 1,
        'The bar slides up the slope into the nine cuts. It was still in the housing groove just after the key went in.', 7, 'In the front view, what touches the tip of the bar?', 'Neither the key nor the pivot touches the tip of the bar. Trace the surface the tip slides along.'],
      ['Disc 3 is on the right. What if you make only the left edge of the key deeper at that position?', ['Disc 3 stays in place', 'Disc 3 swings farther right', 'Disc 3 swings left'], 0,
        'Disc 3 reads only the right edge. Changing the left edge does not move it.', 6, 'Does one disc read both edges?', 'Disc 3 touches only the right edge. Does cutting the left edge change the height on the right?'],
      ['With all dummy grooves enabled, which grooves does a step 4 disc have?', ['A and B', 'A, B and C', 'B and C'], 2,
        'A step 4 disc has no A. The number of dummy grooves depends on the step.', 8, 'Check the last row of the groove table.', 'The table says “No” under A for step 4. Rule out choices that include groove A.'],
      ['With all dummy grooves enabled and tension on, press a step 4 disc twice from rest. Which groove is over the bar?', ['B', 'C', 'A'], 1,
        'Step 4 has no A, so one press takes it to B. The next press goes too far, to C.', 10, 'Find the groove you reach on the first press, then go one step farther.', 'At step 4 the first push reaches B. In the diagram on card 10, look just to the right of B.'],
      ['With traps enabled, all nine discs feel aligned. What could stop the bar partway in?', ['A half cut is too shallow', 'A cut is too wide', 'A spacer is missing'], 0,
        'In this model the half cut is as wide as B but only half as deep. It stops the bar partway in.', 9, 'Two openings look equally wide. How far can the bar enter each one?', 'A shallow groove of the same width takes only the tip. Compare the tip with the bottom of the groove.'],
      ['Three discs are at B. What happens if you release tension in this model?', ['Only those three stay at B', 'All nine return to their starting positions', 'The other six line up at B'], 1,
        'Tension holds the discs in place. Releasing it lets you start over.', 10, 'Even after the bar tilts, what holds the discs in place?', 'Do only three discs lose the force holding them in place? The other six have springs too.'],
      ['You hear one click per disc, starting at the back of a row of nine. Which disc makes the third click?', ['Disc 3', 'Disc 6', 'Disc 7'], 2,
        'Disc 9 is farthest back. The order is 9, 8, 7, so the third click is disc 7.', 11, 'Disc numbers start at the entrance. Where do you start counting clicks?', 'Start at the back with disc 9 as the first sound. Count toward the entrance, 9, 8, then what?'],
      ['Which tool might a carbide plate stop?', ['A pick', 'A tension wrench', 'A drill'], 2,
        'The plate is hard enough to stop a drill as it bores a hole.', 12, 'Which tool bores holes in metal?', 'The pick moves a disc and the wrench applies torque. What does the remaining tool do to metal?'],
      ['What does “5 minutes or more” mean on a keyway attack resistance label?', ['A result under set test conditions', 'A guarantee under all conditions', 'A picking test result'], 0,
        'This rating measures resistance in a keyway attack test. Some burglars may keep trying beyond 5 minutes.', 13, 'Check the name of the rating and how the result was measured.', 'This label reports a destructive test. Can it guarantee a time under other conditions?'],
      ['You have steps 0, 1 and 2 and can choose either edge. How many patterns are there at one position?', ['3', '5', '6'], 1,
        'Steps 1 and 2 on the left and on the right make four patterns. Add the uncut edge once to get five.', 14, 'Does left 0 look different from right 0?', 'Count depths 1 and 2 separately on each edge. Then add just one pattern for the uncut key.'],
      ['There are nine choices at each position. How many patterns can two independent positions make?', ['9', '18', '81'], 2,
        'For each choice at the first position there are nine choices at the second, giving 9 × 9 = 81.', 15, 'Fix the first position. How many choices remain at the second?', 'Each first choice gives nine second choices. How many patterns are there in nine groups of nine?'],
      ['The model gives 9⁹ patterns. A published figure is about 150 million. What can we conclude?', ['The product must have eight discs', 'The figure alone cannot tell us the counting rules', 'It uses only one edge'], 1,
        'The model count depends on its rules. The published figure alone tells us neither how the keys were counted nor how well the lock resists attack.', 15, 'Separate the assumptions of the model from the available information about the product.', 'Can the published figure alone tell you the number of discs or which edges were used?'],
      ['A flat wafer slides into a groove in the housing of a wafer tumbler lock. What blocks the plug?', ['The wafer itself', 'A pivot rod in a C-shaped disc', 'A sidebar'], 0,
        'The end of the wafer extends into the housing groove and blocks the plug directly.', 17, 'Look for the lock with sliding wafers in the comparison.', 'In the table, look for the sliding part that crosses the shear line. Does it need another bar?'],
      ['An English text says “disc tumbler.” What helps you identify the part?', ['The number of keys', 'The shape and motion of the part', 'The color of the housing'], 1,
        'The term can refer to a sliding wafer or a rotating disc. Look at how the part moves in the diagram.', 16, 'The same term can refer to different parts.', 'Can key count or housing color tell you whether the part slides up and down or turns?'],
      ['What do the swinging C-shaped discs and the rotating round discs have in common?', ['One bar enters the aligned cuts', 'Both slide up and down', 'Both line up gaps in pins'], 0,
        'The discs move differently, but in both locks one bar enters the row of cuts and frees the plug.', 18, 'Where does the part that blocked the plug go?', 'One swings and the other rotates. What enters the cuts when they line up in either lock?']
    ]
  };

  const quizGroups = {
    ja: [['錠前の作り', 7], ['道具と防犯性能', 7], ['鍵違いを数える', 3], ['ほかの錠前との違い', 3]],
    en: [['Inside the lock', 7], ['Tools and ratings', 7], ['Counting key patterns', 3], ['Comparing locks', 3]]
  };

  // The words read aloud after an answer: the same as the result shown.
  function quiz(lang) {
    const en = lang === 'en', wrong = en ? 'Incorrect. ' : '不正解です。';
    return quizzes[en ? 'en' : 'ja'].map(question => ({
      correct: question[2], card: pad(question[4]),
      right: (en ? 'Correct. ' : '正解です。') + pieces(question[3]).join(en ? ' ' : ''),
      wrong: wrong + question[5], again: wrong + question[6]
    }));
  }

  function quizPage(lang) {
    const language = lang === 'en' ? 'en' : 'ja';
    const en = language === 'en';
    const items = quizzes[language].map(function (question, i) {
      const number = pad(question[4]);
      const wrong = en ? 'Incorrect. ' : '不正解です。';
      return '<fieldset class="quiz-item" id="quiz-q-' + i + '" tabindex="-1"' + (i ? ' hidden' : '') + '>' +
        '<legend>' + (en ? 'Q' + (i + 1) + '. ' : '問' + (i + 1) + '　') + breakable(question[0]) + '</legend>' +
        '<div class="quiz-options">' + question[1].map(function (choice, j) {
          return '<button type="button" class="quiz-option" id="quiz-opt-' + i + '-' + j + '" aria-pressed="false">' +
            '<span class="quiz-mark" id="quiz-mark-' + i + '-' + j + '" aria-hidden="true"></span>' +
            '<span class="quiz-choice">' + breakable(choice) + '</span><span class="sr-only" id="quiz-note-' + i + '-' + j + '"></span></button>';
        }).join('') + '</div>' +
        // These messages share a grid cell to keep the review link in place.
        '<div class="quiz-result">' +
        '<p class="quiz-wait">' + (en ? 'Choose one answer to see the result.' : '答えを選ぶと、ここに結果が出ます。') + '</p>' +
        '<p class="quiz-right"><b>' + (en ? 'Correct. ' : '正解です。') + '</b>' + pieces(question[3]).map(escape).join(en ? ' <br>' : '<br>') + '</p>' +
        '<p class="quiz-wrong"><span>' + escape(wrong + question[5]) + '</span></p>' +
        '<p class="quiz-again">' + escape(wrong + question[6]) + '</p>' +
        '</div>' +
        '<a class="quiz-review" id="quiz-review-' + i + '" href="#theory-' + number + '">' + (en ? 'Read card ' + number : 'カード' + number + 'を読む') + '</a>' +
        '<p class="quiz-feedback sr-only" id="quiz-feedback-' + i + '" role="status" aria-live="polite" aria-atomic="true"></p>' +
        '</fieldset>';
    });
    let first = 0;
    const groupHTML = quizGroups[language].map(function (group, i) {
      const part = items.slice(first, first + group[1]).join('');
      first += group[1];
      return '<section class="theory-group" aria-labelledby="quiz-group-' + (i + 1) + '"' + (i ? ' hidden' : '') + '>' +
        '<h2 id="quiz-group-' + (i + 1) + '">' + escape(group[0]) + '</h2>' +
        '<div class="card quiz">' + part + '</div></section>';
    }).join('');
    return '<p class="guide" id="quiz-title" tabindex="-1">' +
      (en ? 'Start with a pin tumbler lock for comparison. Choose one answer. If you get it wrong, try again or move on.' : '問1では比較のためにピンタンブラー錠を取り上げます。答えを1つ選んでください。間違えても、解き直すか次に進めます。') + '</p>' +
      groupHTML +
      '<div class="actions quiz-actions" id="quiz-actions"><button type="button" id="quiz-prev"></button>' +
      '<button type="button" class="primary" id="quiz-next"></button></div>' +
      '<div class="card quiz-end"><div id="quiz-summary"><h2 id="quiz-results-title" hidden>' + (en ? 'Results' : '解答結果') + '</h2>' +
      '<p id="quiz-score" role="status" tabindex="-1"></p><p id="quiz-recap" class="small" hidden></p>' +
      '<button type="button" id="quiz-resume" hidden></button>' +
      '<small id="quiz-storage" class="small" hidden>' +
      (en ? 'Reloading the page clears your answers and score.' : 'ページを再読み込みすると、解答と得点は消えます。') +
      '</small></div><button type="button" id="quiz-reset">' +
      (en ? 'Restart quiz' : '最初からやり直す') + '</button></div>';
  }

  root.RotaryContent = Object.freeze({ help, learning, quiz, quizPage, questionCount: quizzes.ja.length, cardCount: cards.ja.length });
}(typeof globalThis === 'object' ? globalThis : this));
