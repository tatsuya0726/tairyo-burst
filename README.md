# 大漁バースト！

スマホでもPCでも遊べる3D釣りアクション。

**遊ぶ → https://tatsuya0726.github.io/tairyo-burst/**

`index.html` 1ファイルで動き、読み込んだ後は通信しません。

- 操作：見下ろし画面でタップした場所へ投げる → 「！」でタップ → 長押しで巻く → 矢印の方向へ竿を倒す → 赤い警告で離す
- キーボード：スペース＝投げる・巻く、← →＝竿、E＝必殺
- 魚・海・エフェクト・音楽はすべてコード生成。外部利用は three.js (MIT) と、フォント Dela Gothic One / M PLUS Rounded 1c (SIL OFL 1.1) のみ
- 魚は32種と宝箱（うち「幻」の10種は架空の魚）
- メダルはゲーム内の点数で、課金要素はありません

## 開発

- `npm install` → `npm run build` で `src/` から `index.html` を生成
- 魚の追加・強さ・配当は `src/species.js`、竿は `src/fx.js` の `RODS`、海は `src/world.js` の `STAGES`
- 文字を増やしたら、環境変数 `PYFT` に pyftsubset のパスを入れてビルドするとフォントを再生成
- 検証（Edge使用）：`node tools/shot.mjs 出力先 幅 高さ aim,fight`（撮影）、`node tools/sim.mjs balance|run`（自動プレイ）、`node tools/live.mjs 出力先 幅 高さ`（実時間）、`node tools/bite.mjs index.html 0`（食いつくまでの時間。0〜2は海）、`node tools/tap.mjs 幅 高さ`（タップ位置と着水点のずれ）、`node tools/mobile.mjs 出力先 [URL]`（スマホ相当のタッチ操作で通し確認）
