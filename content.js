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
        'A rotary disc tumbler lock has a row of discs that swing left and right inside the plug, and one locking bar that lies along the row at the bottom of the plug. With the right key, the cut in every disc comes right over the bar, the bar drops into the cuts, and the plug turns.',
        ['How a disc works: one disc as a solid you can turn, the names of its parts, how a left and a right disc swing, and four discs with their spacers and rods over the locking bar',
          'Open with a key: put a key in, watch the discs swing, and turn the plug',
          'The other tabs (Open with tools, Count key differs, Learn, Quiz) are in preparation']],
      ['Words',
        ['Disc: a C-shaped plate in the plug. It swings about the pivot rod through the hole in its head. When nothing pushes it, the tumbler spring swings it to its far end',
          'Cut: the square notch in the outer edge of the lower arm of a disc. The locking bar can drop into it only when it is right over the bar',
          'Dummy grooves: shallow grooves beside the cut that make picking harder. The discs in these two tabs have none (they will be covered in Learn and Open with tools)',
          'Locking bar: a bar that lies at the bottom of the plug along the row of discs, on the boundary between the plug and the housing. While it is in the groove of the housing, the plug cannot turn',
          'Tumbler spring: a wire from the head of a disc that presses on the wall of the plug. It sets where the disc rests with no key',
          'Spacer: a thin plate between two discs',
          'Backup pin: a round rod that runs under the key. The lower arm of each disc is scooped out to clear it',
          'Pivot rod: the rod through the heads of the discs. There is one for the left discs and one for the right discs',
          'Shear line: the boundary between the plug and the housing (purple dashes)',
          'Left and right discs: each disc reads only one edge of the key, the left edge or the right edge (blue = left, orange = right)',
          'Step: the depth of a cut on the key, from 0 to 4. A larger step is a deeper cut, that is, a lower bitting']],
      ['Controls',
        ['Solids in “How a disc works”: drag to turn them, or select one and use the arrow keys (Home goes back to the start)',
          'Key: drag the key in the view from the bar side left or right. “Insert key” moves it too. With the keyboard, select the key in the drawing and use the left and right arrow keys (Home and End for the ends)',
          'Plug: when the key is all the way in and the plug can turn, “Turn the plug” turns it by 90°. Press “Turn back” before pulling the key out. With the bar and a key that does not fit all the way in, the button still works: the plug turns a little, until the bar meets the lower edge of a disc, and comes back',
          'Numbered circles: the front view shows that disc',
          'Side & bar side and Front: below 1024px wide, the switch above the drawing chooses the view. From 1024px both are shown side by side',
          'Locking bar: With | Without: takes the bar out of the model. Without it, any key all the way in turns the plug',
          'Make your own key: choose 0, left 1 to 4, or right 1 to 4 for each of the nine places',
          'Help: press Esc to close']],
      ['What the model leaves out',
        'This is a fictional lock with nine discs. The sizes and the angles are teaching values, not those of a real product. The order of left and right discs and the key are made up for this model. Each disc is drawn swinging by 3° for each step of the key; the real angle is different. The shapes of the discs and the bar follow the structure of the real parts, but the sizes are those of the model. The 90° of the turn is one example. The force of the springs and friction are not calculated. Product names, real keys, how to take a lock apart, and how to open a lock without its key are not covered.']
    ] : [
      ['このツールでわかること',
        'ロータリーディスクタンブラー錠は、内筒の中で左右に振れるディスクの列と、列に沿って内筒の下に横たわる1本のロッキングバーでできた錠前です。合う鍵を入れると、全部のディスクの切り欠きがバーの真上にそろい、バーが切り欠きに入って内筒が回ります。',
        ['ディスクのしくみ：ディスク1枚の立体を回して見て、部分の名前、左右のディスクの振れ方、4枚と仕切板・回転軸の棒・ロッキングバーの関係を確かめる',
          '鍵で開ける：鍵を入れ、ディスクが振れる様子を見て、内筒を回す',
          'ほかのタブ（道具で開ける・鍵違いを数える・座学・確認問題）は準備中']],
      ['言葉',
        ['ディスク：内筒の中のC字の板。頭の穴を通る回転軸のまわりに振れる。押すものがないと、タンブラーバネで端まで振れる',
          '切り欠き：下の腕の外側の四角いくぼみ。バーの真上に来たときだけ、ロッキングバーが入り込める',
          'ダミーの溝：ピッキングを防ぐために切り欠きのとなりに付ける浅い溝。どちらのタブのディスクにも付けていない（座学と「道具で開ける」で扱う予定）',
          'ロッキングバー：内筒の下で、ディスクの列に沿って内筒と外筒の境目に横たわる棒。外筒の溝に入っている間、内筒は回らない',
          'タンブラーバネ：ディスクの頭から出て内筒の壁を押す針金。鍵がないときの位置を決める',
          '仕切板：ディスクとディスクの間の薄い板',
          'バックアップピン：鍵の下を通る丸い棒。ディスクの下の腕はこれを避けてえぐれている',
          '回転軸：ディスクの頭を通る棒。左のディスク用と右のディスク用がある',
          'シアライン：内筒と外筒の境目（紫の点線）',
          '左のディスクと右のディスク：各ディスクは鍵の左の縁か右の縁の一方だけを読む（青＝左、橙＝右）',
          '段差：鍵の刻みの深さ（0から4）。数が大きいほど深く削る（鍵山が低い）']],
      ['動かし方',
        ['「ディスクのしくみ」の立体：ドラッグで回す。キーボードでは図を選び、矢印キーで回す（Homeキーで最初の見え方へ）',
          '鍵：バーの側から見た図の鍵を左右にドラッグする。「鍵を入れる」でも動く。キーボードでは図の鍵を選び、左右の矢印キーで動かす（HomeとEndで端へ）',
          '内筒：鍵を奥まで入れて回せるとき、「内筒を回す」で90°回る。鍵を抜く前に「元に戻す」を押す。ロッキングバーありで合わない鍵を奥まで入れたときも押せて、内筒はバーがディスクの下端に当たる所まで少し回り、元に戻る',
          '番号の丸：正面から見た図がそのディスクに替わる',
          '真横とバー側｜正面から：幅1024px未満では、図の上の切り替えで図を選ぶ。幅1024px以上では2つの図を並べて出す',
          'ロッキングバー：あり｜なし：模型からバーを外す。なしでは、奥まで入れたどの鍵でも内筒が回る',
          '自分で鍵を作る：9か所それぞれで、0、左の1から4、右の1から4のどれかを選ぶ',
          'ヘルプ：Escキーで閉じる']],
      ['扱わないこと',
        '9枚のディスクを持つ架空の錠前です。寸法と角度は教材上の値で、実在の製品のものではありません。左右の並びと鍵は、この模型のために決めたものです。ディスクの振れは、鍵の段差1段につき3°で描いています。実物の角度とは違います。ディスクとバーの形は実物の構造に合わせましたが、寸法は模型の値です。回る角度の90°は一例です。ばねの力と摩擦は計算していません。製品名、実物の鍵の値、分解の手順、鍵を使わずに開けるためのこつは扱いません。']
    ];
    return '<div class="help-sections">' + sections.map(function (section) {
      return '<section><h3>' + escape(section[0]) + '</h3>' + section.slice(1).map(function (part) {
        if (Array.isArray(part)) return '<ul>' + part.map(function (item) { return '<li>' + pieces(item).map(escape).join(en ? ' <br>' : '<br>') + '</li>'; }).join('') + '</ul>';
        return pieces(part).map(function (piece) { return '<p>' + escape(piece) + '</p>'; }).join('');
      }).join('') + '</section>';
    }).join('') + '</div>';
  }

  root.RotaryContent = Object.freeze({ help: help });
}(typeof globalThis === 'object' ? globalThis : this));
