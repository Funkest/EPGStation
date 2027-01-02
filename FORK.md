# Fork notes

[l3tnun/EPGStation](https://github.com/l3tnun/EPGStation) v2.10.0のforkである. upstreamのv3は全面的な書き直しのため, 丸ごとは追わず, 必要な修正だけを取り込む. この文書は, upstreamをどこまで確認し, 何を取り込み, 何を見送ったかの台帳である.

## 現状

| 項目 | 値 |
|---|---|
| 基点 | upstreamのv2.10.0 (`5cf2ea38`) |
| 確認済みの範囲 | upstreamの `v3` branchの `807c5781` (2026-10-28) まで. 最新のtagは `v3.0.0-beta4`. 2027-01-02の時点で, これより後のcommitは無い. 次回はこれより後を見る |
| 最新のrelease | `release/2.10.0-fork.4` |
| image | `ghcr.io/funkest/epgstation-fork:<版>` と `:debian` (最新のrelease. arm64) |
| Node.js | 24.24.0 (supportは2028-04-30まで). `Dockerfile.debian` と `test/fork-e2e/run.sh` の両方に書いてある |
| 既知の脆弱性 (`npm audit --omit=dev`) | server 33件 (critical 1), client 8件 (critical 0) |

- `master`: upstreamの写し. 変更しない
- `fork/main`: 本番用. 既定branch

### upstreamから取り込んだもの

v3のcodeはそのままでは当たらないため, いずれもv2のcodeへ書き起こした.

| release | upstreamのissue / commit | 内容 |
|---|---|---|
| fork.2 | #603 / `e18c4bec` | drop checkが録画の先頭を数え漏らす問題を修正 |
| fork.3 | #724 / `e18c4bec` | 録画streamの要求に応答が無い時, 30秒で打ち切って5秒後に再試行する. streamを得られない間は番組の終了時刻まで続ける. tunerの不足 (503) と, streamを得た後の失敗は, 従来どおり4回で失敗とする |
| fork.3 | #701 / `e18c4bec` | 手動の時刻指定予約が, 再起動の後に録画されない問題を修正 |
| fork.4 | #744 / `36c0db5e` | Mirakurunへの接続を再利用しない. Node.js 19からは既定で再利用し, Mirakurunが閉じたstreamの接続で次のstreamを要求すると, 応答が返らず録画の先頭が欠ける. v3はstreamの要求だけを対象とするが, このforkではすべての要求を対象とする |
| fork.4 | #713 | 予約の時刻になっても録画が始まらないことがある問題への対処. 予約までの待機を60秒ごとに分け, その都度時計を見直す. v3はtimerを作り直して対処した. 報告に原因の特定は無いため, 予約の開始を長期に見る |

### forkで加えたもの

| release | 内容 |
|---|---|
| fork.1 | arm64のimageをbuildするworkflow, 開発用のMariaDBの定義 |
| fork.1 | 録画の失敗と理由の表示 (`recorded.endStatus`, `recorded.failReason`), 空の録画entryの抑止 |
| fork.1 | 録画の中断, tunerの使用状況の表示, tunerの競合の原因を示すdialog |
| fork.1 | video fileの無い録画をUIから削除できない問題と, 時刻指定予約を削除できない問題の修正 |
| fork.3 | `npm audit fix` (互換範囲の更新のみ. serverは48件から, clientは13件から減った) |
| fork.3 | 録画部分の通し試験 (`test/fork-e2e`) |
| fork.4 | #751 (v2.10.0の報告. upstreamは未対応): 番組情報の全件更新が2つ同時に走らないようにした. 起動時の更新が10秒を超えると, 2回目が重なって走り, DBのdeadlockが起きていた |
| fork.4 | Node.jsを18から24へ更新 |
| fork.4 | 通し試験に, 本番と同じMariaDBで走らせる指定 (`FORK_E2E_DB=mysql`) を追加 |

### 見送ったもの

| upstreamのissue / commit | 内容 | 理由と, 再検討する時 |
|---|---|---|
| (依存の残り) | 版を固定している直接の依存 (`express`, `body-parser`, `socket.io`, `axios`, `multer`, `typeorm`, `sqlite3` 等) の脆弱性 | 外部に公開しない前提で据え置く. 公開する時 |
| #727 / `a11abf0d` | 正規表現の検索語の全角を半角へ変換 | 正規表現を使うruleが無い. 使い始めた時 |
| `5aebc664` | 録画の書き込みbufferを1 MiBへ拡大 | 書き込みの遅れによるpacket lossが起きていない. 起きた時 |
| `96553f63` | 録画fileをdiskへ書き切ってから完了を通知 | 録画の直後に電源が落ちた時だけ効く. 録画直後のfileの破損が起きた時 |

### 対象外

v2.10.0にも在り得るが, 本番の使い方では当たらないissue. 使い方を変えた時は見直す.

| issue | 当たる条件 |
|---|---|
| #703 | 録画の保存先が2つ以上あり, 空き容量による自動削除を使う |
| #704 | ruleで重複録画の排除を使う |
| #705, #689 | encodeと, その完了時のcommandを使う |
| #694 | 録画の保存先でsubdirectoryを使い, 外部appで視聴する |
| #721 | 録画の保存先がNFSかCIFS |
| #723 | 別のMirakurunをtunerとして使う |
| #687 | 条件なし. 持っていない番組の削除通知でerrorが記録されるが, 害は無い |

v3だけにある画面, 新機能 (BS4K, encodeの待ち行列等), test, 文書. v3は約290 commitあり, 中身まで読んだのは録画に関わる一部で, 残りは件名で判断した.

## 取り込みの方法

判断の基準は「録画の失敗を防ぐ修正」と「脆弱性の修正」である. 新機能は原則見送る.

1. 確認済みの範囲より後のcommitと, upstreamで動きのあったissueを読む. v3は変更が多いため, **利用者の報告であるissueから入る方が漏れにくい.** closeされたissueが, v2のcodeに残っていないかを見る.

    ```bash
    git fetch upstream --tags
    git log --reverse --no-merges --format='%n######## %h %cs %s%n%b' <確認済みのcommit>..upstream/v3
    gh issue list -R l3tnun/EPGStation --state all --limit 60 --search 'updated:><前回の日付> sort:updated-desc'
    ```

2. 修正はv2のcodeへ書き起こす. **upstreamの直し方が前提とするものも確かめる.** 例えば #724 は, 打ち切りだけを移すと, 開始の遅れた番組を録り逃す. Mirakurunは番組が放送波の上で始まるまで応答しないためで, upstreamは終了時刻までの再試行と組にしている.
3. 依存も見る: serverと `client/` のそれぞれで `npm audit --omit=dev`.
4. DBのschemaの変更は, tableや列の追加に限る. imageを戻すだけで, 前の版へrollbackできるようにするためである.
5. 試験する (約3分. Dockerだけで動き, Mirakurunもtunerも要らない). 直した点の場面を足し, 直す前のcodeで失敗することも確かめる.

    ```bash
    test/fork-e2e/run.sh
    FORK_E2E_DB=mysql test/fork-e2e/run.sh
    ```

    偽のMirakurunを相手に, 予約, 再起動, 録画を通す. 応答しない, 開始が遅れる, tunerが無い, 接続が切れる, 途中で予約を消す, 起動時の全件更新が長引く, 待機中に時計が進む, の各場面を含む. 待ち時間は短縮している. WSLでは時計が1分に数回, 約3秒ずつ飛ぶことがあり, 表示される要求の時刻がその分ずれる. 画面は含まないので, `client/` を変えた時は別に `npm run build` と表示を確かめる.
6. この文書の「現状」と「経緯」を改め, `fork/main` へpushする.
7. `release/2.10.0-fork.<N>` のtagをpushすると, GitHub Actionsがimageをbuildする.

## 経緯

新しいものを上に置く.

- 2027-01-02: fork.4. Node.jsを24へ上げ, 併せて要る #744 と #713, 残っていた #751 を直した
- 2026-12-29: fork.3. fork.2の時は, 候補をissueの一部から拾っただけで漏れがあった. upstreamのissueを見直し, #724と #701 がforkにも残ることを通し試験で確かめてから直した
- 2026-12-29: fork.2. #603を反映
- 2026-07-15: fork.1. upstreamのv2.10.0を基点に, 独自の機能を加えた
