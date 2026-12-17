<!--
---
id: day139
slug: rotary-disc-tumbler-explorer
title: "Rotary Disc Tumbler Explorer"
subtitle_ja: "左右に振れるディスクとロッキングバーでわかるロータリーディスクタンブラー錠の仕組み"
subtitle_en: "How a key swings the discs until the locking bar drops"
description_ja: "ロータリーディスクタンブラー錠の仕組みを、左右に振れるディスクとロッキングバーの動きで確かめるシミュレーターです。合う鍵を入れると9枚のディスクの切り欠きが一列にそろい、ロッキングバーが切り欠きに入って内筒が回ります。図の中の鍵を自分で動かせます。ロッキングバーを外すと合わない鍵でも内筒が回ることも確かめられます。"
description_en: "A simulator of how a rotary disc tumbler lock works, shown by how a key swings its discs until the locking bar drops. With the right key, the cuts of all nine discs line up and the locking bar drops into them, so the plug turns. Move the key in the drawing yourself, and take the locking bar out to see that any key then turns the plug."
category_ja:
  - 物理的セキュリティ
category_en:
  - Physical Security
difficulty: 2
tags:
  - rotary-disc-tumbler
  - locking-bar
  - lock-mechanism
  - physical-security
  - interactive-learning
repo_url: "https://github.com/ipusiron/rotary-disc-tumbler-explorer"
demo_url: "https://ipusiron.github.io/rotary-disc-tumbler-explorer/"
hub: true
---
-->

[English](README.en.md) · 日本語

# Rotary Disc Tumbler Explorer - 左右に振れるディスクとロッキングバーでわかるロータリーディスクタンブラー錠の仕組み

![GitHub Repo stars](https://img.shields.io/github/stars/ipusiron/rotary-disc-tumbler-explorer?style=social)
![GitHub forks](https://img.shields.io/github/forks/ipusiron/rotary-disc-tumbler-explorer?style=social)
![GitHub last commit](https://img.shields.io/github/last-commit/ipusiron/rotary-disc-tumbler-explorer)
![GitHub license](https://img.shields.io/github/license/ipusiron/rotary-disc-tumbler-explorer)
[![GitHub Pages](https://img.shields.io/badge/demo-GitHub%20Pages-blue?logo=github)](https://ipusiron.github.io/rotary-disc-tumbler-explorer/)

**Day139 - 生成AIで作るセキュリティツール200**

Rotary Disc Tumbler Explorerは、ロータリーディスクタンブラー錠の仕組みを、左右に振れるディスクとロッキングバーの動きで学ぶシミュレーターです。
合う鍵を入れると、9枚のディスクが左右に振れて切り欠きが一列にそろい、ロッキングバーが切り欠きに入って内筒が回る様子を、図の中の鍵を自分で動かして確かめられます。
「ロッキングバー：あり｜なし」を切り替えると、バーがないときは合わない鍵でも内筒が回ることを確かめられます。

いまは「ディスクのしくみ」と「鍵で開ける」の2つのタブを作ってあります。
ほかの4つのタブ（道具で開ける・鍵違いを数える・座学・確認問題）は準備中です。

## 🌐 デモページ

👉 **[https://ipusiron.github.io/rotary-disc-tumbler-explorer/](https://ipusiron.github.io/rotary-disc-tumbler-explorer/)**

ローカルでは、このフォルダーの[index.html](index.html)をブラウザーで開いて使用できます。

## ✨ 機能

### ディスクのしくみ

- ディスク1枚の立体：横に口が開いたC字の薄い板。頭の穴2つ（回転軸の棒とタンブラーバネ）、下の腕の外側の切り欠き、頭から出るタンブラーバネの針金、板の厚みが見える。ドラッグ・タッチ・矢印キーで自由に回せ、「斜めから・正面から・横から（厚み）・最初の見え方に戻す」で見え方を替えられる
- ディスクの部分の名前：❶切り欠き ❷C字の口 ❸鍵が押す面 ❹頭と回転軸の穴 ❺タンブラーバネ ❻バックアップピンの逃げ。名前を押すと、正面の図と立体の両方でその部分に色が付く
- 左と右、鍵の深さで振れ方が変わる：深さ0〜4を選ぶと、左のディスクと右のディスクが頭の穴の回転軸のまわりに逆の方向に振れる。鍵がないときの静止位置から、深さ0で15°、1段につき3°ずつ少なく押し戻される
- 4枚のディスク（左2枚・右2枚）に仕切板3枚・回転軸の棒2本・バックアップピン・下のロッキングバーを組んだ立体：合う鍵では切り欠きがバーの真上に一列に並び、1枚だけ合わない鍵では3番のディスクの下端がバーの真上に来る

### 鍵で開ける

- 縦に重ねた2つの図：上は真横から見た図（バーの所で切った断面。ディスクの頭と腕、仕切板、回転軸の棒、バックアップピン、下のロッキングバーと2本のコイルバネ。鍵は厚みだけの細い帯）、下はバーの側から見た図（バーを外して下から見上げる。平たい鍵の刃の上の縁が鍵の右の縁、下の縁が左の縁。各ディスクの下の腕が鍵をまたぎ、切り欠きがくぼみとして見える）。2つの図でディスクの位置をそろえ、ディスクの列全体を押すとそのディスクを選べる
- 選んだディスクを正面から見た図（外筒・下のハの字の溝・内筒・回転軸のまわりに振れるC字のディスク・タンブラーバネ・バックアップピン・鍵の断面・下のロッキングバー）と、下のバーの所の拡大図。幅1024px以上は重ねた図の右に並べ、狭い画面では「真横とバー側｜正面から」で切り替える
- 鍵A・B・C：鍵Bが合う鍵、鍵Aは5番の鍵山が低い鍵、鍵Cは5番の鍵山が高い鍵。結果は試すまで出さない
- ロッキングバー：あり｜なし。なしでは、奥まで入れたどの鍵でも内筒が回る
- 鍵の左右のドラッグ、「鍵を入れる／鍵を抜く」、「内筒を回す／元に戻す」
- 状態の文：そろった切り欠きの枚数、いま起きたこと、「なるほど」の1文
- 畳んだ欄：凡例、鍵の位置と速さ、自分で鍵を作る（9か所それぞれ0・左1〜4・右1〜4）
- 日本語と英語、ライトモードとダークモード、キーボードでの操作、OSの動きを減らす設定への対応

## 🔬 教材モデルと限界

- 9枚のディスクを持つ架空の錠前。寸法と角度は教材上の値で、実在の製品のものではない
- ディスクの左右：入口から左・右・右・左・左・右・左・左・右。段差：2・0・4・1・3・2・0・4・1
- 鍵Bの左の縁：2・0・0・1・3・0・0・4・0、右の縁：0・0・4・0・0・2・0・0・1（数が大きいほど深く削る＝鍵山が低い）
- ディスクは自分の側の縁だけを読み、ずれ＝読んだ深さ−段差。鍵がないときは深さ5（タンブラーバネで端まで振れた位置）
- 振れの角度は、鍵の段差1段につき3°（図用の値）。鍵がないときは15°
- ディスクとバーの形は実物の構造に合わせた教材用の模型で、寸法は実物のものではない
- ダミーの溝：段差0・1はA溝、段差2・3はA溝とC溝、段差4はC溝
- ロッキングバーありでは9枚ともそろったときだけ、なしでは鍵を奥まで入れれば内筒が回る
- 製品名、実物の鍵の値、分解の手順、鍵を使わずに開けるためのこつは扱わない

## 🧪 テスト

Node.js 22以上で、依存パッケージをインストールせずに実行できます。

```sh
npm test
```

ディスクのずれ（鍵なし・鍵A・B・C・左右を入れ替えた錠前）、回せる条件（バーあり・なし）、図の形、画面の部品と状態の文、CSP・保存する値・外部リンク、公開用ファイルを検証します。

Python、Playwright、Chromiumが導入済みなら、同梱スクリプトでローカル版の画面を撮影できます。
スクリプトはブラウザーやパッケージを自動インストールしません。

```sh
python scripts/capture-screenshots.py --out assets
python scripts/capture-disc-tab.py --out assets --width 390
```

1つ目は「鍵で開ける」タブを、2つ目は「ディスクのしくみ」タブを撮影します。

## 🔒 データの扱いと安全対策

- 保存する設定：言語と明暗だけをlocalStorageへ保存する
- 外部ライブラリー、CDN、乱数、通信を使わない。meta CSPでスクリプトとスタイルを同一配信元へ制限する
- 外部リンク：別タブで開くリンクにnoopenerとnoreferrerを指定する

## 📄 ライセンス

MITライセンスで公開しています。
詳しくは[LICENSE](LICENSE)を参照してください。

## 🛠️ このツールについて

本ツールは、「生成AIで作るセキュリティツール200」プロジェクトの一環として開発されました。
プロジェクトの詳細やほかのツールについては、以下のページをご覧ください。

🔗 [https://akademeia.info/?page_id=44607](https://akademeia.info/?page_id=44607)
