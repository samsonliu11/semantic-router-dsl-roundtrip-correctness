# vLLM Semantic Router 中跨 DSL 往返轉換與視覺化編輯器的配置語義保持研究

一份獨立技術研究報告，也是一項關於四個相關缺陷的實證軟體工程案例研究。

Samson Liu，亞伯達大學計算科學專業人工智慧方向。版本 1.0.0，2026 年 12 月 29 日。

本文研究的四個修復都由作者本人撰寫。這項工作沒有經過同行審查，亞伯達大學和 vLLM Semantic Router 專案都沒有為它背書。

## 摘要

vLLM Semantic Router 用多種形式儲存同一份路由配置：YAML、一種文字語言（DSL）、Go 中的語法樹、JSON，以及視覺化表單的狀態。它們之間的每一次轉換都可能遺失或改變某項設定。我們研究了四個這樣的缺陷及其修復，這些缺陷在 2026 年 12 月 15 日至 2026 年 12 月 25 日之間報告。三個修復已經合併。第四個，即拉取請求 #9178，已獲核准，但仍未合併。

我們執行上游九個版本的原始程式碼（Go 和 TypeScript），輸入包括已公開的重現步驟、窮舉網格、{{pb.documents}} 份生成的文件，以及上游儲存庫中能夠載入的 {{rw.unique}} 份互不相同的配置。

- **四個缺陷彼此獨立。** 它們分別位於不同的步驟：Go 反編譯器和編譯器（A）、視覺化表單（B）、對程式碼區塊結尾的尋找（C）和預覽（D）。沒有一個修復能修好另一個案例的缺陷。
- **一次無關的編輯可能在沒有報錯的情況下改變配置。** 在 {{ed.docs}} 份生成的文件上，修復之前僅僅提高一條路由的優先順序，就在 {{ed.before.all.silent}} 份中靜默改變了模型設定，在 {{ed.before.all.rejected}} 份中產生了無法讀取的文字。四個修復全部應用後，在七類共 {{ed.after.runs}} 次編輯中，兩種情況都沒有出現。
- **預覽與儲存的文字不一致**：在兩者都能讀取的 {{pv.before.D.grid.comparableAST}} 個網格測試案例中，有 {{pv.differ.share}} 不一致。改用一個共享函式之後，全部 {{pv.after.B.grid.sameAST}} 個測試案例都一致。
- **一致不等於保持。** 在修復 D 之後、修復 B 之前，預覽與儲存處處一致，但兩者都遺失了同樣的 {{pv.lostAfterD}} 個值。
- **缺陷仍然存在。** 本報告列出的 {{rs.candidates}} 個候選缺陷中，{{rs.left}} 個在應用全部四個修復後仍能重現，而且這份清單並不完整。四個後續 issue 仍在上游開放，目前沒有修復。在普通的生成文件中，仍有 {{pb.after.valid.share}} 的編輯失敗，多數是因為視覺化編輯器找不到它應該編輯的程式碼區塊。

在專案自己的配置檔中，遺失設定的情況很少：修復 B 之前，{{rw.edits}} 次編輯中有 {{rw.b.beforeB.failedEdits}} 次遺失了值，涉及 {{rw.sources}} 份文字中的 {{rw.b.beforeB.documentsWithFailure}} 份。

## 1. 引言

如果一份配置可以用多種方式編輯，它就必須經得起從一種形式轉換到另一種形式再轉換回來。在 vLLM Semantic Router 中，維運人員可以撰寫 YAML、撰寫 DSL，也可以在 Dashboard 的表單（稱為 Builder）中填寫。每次匯入、編輯和部署時，專案都會在這些形式之間轉換。

下面是最小的例子。一條路由包含這條陳述式：

```
MODEL "qwen3-8b" (reasoning = false, reasoning_description = "Prefer fast, direct answers.", rung = 1)
```

維運人員在 Builder 中開啟這條路由，只修改優先順序，然後儲存。修復之前，儲存的文字變成：

```
MODEL "qwen3-8b" (reasoning = false)
```

系統沒有任何提示。文字有效，配置能夠載入，但這個模型失去了它在路由階梯上的位置，也失去了模型選擇器可能讀取的描述。

四個 issue 描述了這類故障。我們用字母指代它們。

| 案例 | Issue | 修復 | 出了什麼問題 | 2026 年 12 月 29 日的狀態 |
| --- | --- | --- | --- | --- |
| A | [#8978](https://github.com/vllm-project/semantic-router/issues/8978) | [#9011](https://github.com/vllm-project/semantic-router/pull/9011) | YAML 到 DSL 再到 YAML 的往返轉換遺失 `reasoning_description` | 已合併 |
| B | [#9013](https://github.com/vllm-project/semantic-router/issues/9013) | [#9178](https://github.com/vllm-project/semantic-router/pull/9178) | 在 Builder 中儲存會遺失 `reasoning_description` 和 `rung` | **未合併**，已核准 |
| C | [#9174](https://github.com/vllm-project/semantic-router/issues/9174) | [#9246](https://github.com/vllm-project/semantic-router/pull/9246) | 字串和註解中的大括號干擾對程式碼區塊結尾的尋找 | 已合併 |
| D | [#10102](https://github.com/vllm-project/semantic-router/issues/10102) | [#10250](https://github.com/vllm-project/semantic-router/pull/10250) | 預覽顯示的 `MODEL` 陳述式與實際儲存的不同 | 已合併 |

B 是主要案例。它的遺失過程經過程式碼中的四個位置，但這是一個缺陷，我們只計一次。

**貢獻。** 根據原始碼、issue 和審查記錄重建了四個缺陷，並把因果關係與巧合分開。一個小型形式化模型，說明哪些轉換可以在哪一步修復。十八項實驗，用獨立的生成器檢驗每個版本的原始程式碼，並涵蓋四個修復的全部 {{ab.combinations}} 種組合。一份並不完整的剩餘缺陷清單。我們不聲稱方法是新的。我們的文獻檢索不是系統性的。

## 2. 相關工作

**往返轉換。** 透鏡 [1] 和 Boomerang [2] 從同一份描述建構轉換的兩個方向，並用定律規定往返之後必須保持什麼。Czarnecki 等人 [3] 綜述了各領域中的這類雙向變換。往返工程讓模型與程式碼保持同步 [4, 5]。路由器採用的是更傳統的設計：每個方向都由人手工撰寫。我們的往返性質接近透鏡的一條定律：把未經修改的檢視寫回，不應改變任何內容。

**輸出器與剖析器。** 可逆語法描述 [6] 和 FliPpr [7] 從同一來源推導出剖析器和輸出器，Narcissus [8] 推導出經過驗證的編碼器和解碼器。CompCert [9] 和經過驗證的剖析器 [10] 證明了整個編譯器或剖析器的語義保持。修復 D 朝這個方向邁出了一小步：兩個輸出函式變成了一個。它沒有推導出任何東西，也沒有證明任何東西。

**配置錯誤。** 許多現場故障來自配置錯誤 [11, 13]，而系統常常不加提示地接受它們 [12]。在我們的案例中，犯錯的是工具，而不是使用者。關於綱要演化 [14] 和軟體升級 [15] 的研究討論了一種相關的故障：一方認識了新欄位，另一方卻沒有。B 正是這樣產生的。

**測試。** 我們使用隨機生成和失敗輸入縮減 [16, 20, 21]、兩種實作之間的比較 [17]、用多次執行之間的關係代替完整規格 [18, 19]，以及變異測試 [22, 23]。我們自己的生成器建構了文件，因此知道正確答案，由它充當判定依據。報告遵循案例研究的指引 [24]。

## 3. 問題表述

*已設定的值*是一個模型引用中的某項設定，它在 Go 語法樹中不同於「未設定」。我們追蹤九項：模型名稱、`reasoning`、`effort`、`mode`、`reasoning_description`、`lora`、`param_size`、`weight` 和 `rung`。對每份被測文件的每個已設定的值，恰好發生以下情況之一：*保持*、*遺失*（讀回時為未設定）、*改變*（讀回時為另一個值），或*不可讀*（剖析器拒絕整份文件）。

首先要確定「未設定」的含義，因為各種形式並不相同。

| DSL 文字中 | 語法樹和表單中 | 在 Builder 中儲存之後 |
| --- | --- | --- |
| 沒有該選項 | 未設定 | 仍然沒有 |
| `reasoning = false` | false，與未設定不同 | 保持 |
| `weight = 0`、`rung = 0`、空字串 | 在 Go 中與未設定無法區分 | 選項從文字中消失；語法樹相等 |
| null | DSL 中無法書寫；JSON 會省略這類欄位 | |
| 預設值 | 把缺少的 `use_reasoning` 變成 false 的是載入器，而不是 DSL | 沒有該選項 |
| 未知選項，或 `rung = 1.0` | 剖析器忽略它，不給出診斷 | 選項從文字中消失 |
| 語法錯誤 | 文件被拒絕 | |

第三列和最後兩列是現有設計的限制。我們單獨統計它們，從不算作保持。本研究圍繞八個問題展開。

| | 問題 | 實驗之前的預期 |
| --- | --- | --- |
| RQ1 | 哪些轉換會遺失資訊？ | 每個案例對應一個步驟 |
| RQ2 | 一次無關的視覺化編輯能否在沒有報錯的情況下改變配置？ | 修復前能，修復後不能 |
| RQ3 | 預覽與儲存的文字有多常不一致？ | 在 D 之前，大多數填有設定的路由都不一致 |
| RQ4 | 追蹤字串和註解能否找到程式碼區塊的正確結尾？ | 能，對 Go 詞法分析器接受的所有文字都成立 |
| RQ5 | 一個共享的序列化函式能否消除不一致？ | 能，對它所認識的設定成立 |
| RQ6 | 四個修復能否協同工作而不引入迴歸？ | 能 |
| RQ7 | 還有什麼會失敗？ | 不受支援的設定，以及模型引用之外的結構 |
| RQ8 | 這些修復的代價是什麼？ | 執行時間沒有明顯變化；需要修改的位置更少 |

實驗計畫及其判定標準在第二項實驗之前就已凍結（[experiments/plan.md](../experiments/plan.md)）。本儲存庫從發佈版本開始，因此它的歷史無法證明這一日期。之後的每處改動都列在 [evidence/changes-after-freeze.md](../evidence/changes-after-freeze.md) 中。

## 4. 現有架構

![模型引用經過的路徑，以及每個案例造成損害的位置](../figures/fig01_architecture.png)

*圖 1. 報告這些缺陷時，模型引用在系統中經過的路徑。字母標出四個案例所涉及的步驟。*

**Go 一側。** `Decompile` 把已載入的配置寫成 DSL 文字。剖析器建構語法樹，`Compile` 把語法樹變成配置，再由一次合併把結果放回基礎配置。語法樹也會匯出為 JSON。Dashboard 執行同樣的 Go 程式碼，只是編譯成了 WebAssembly。

**Dashboard 一側。** Builder 把 JSON 語法樹讀入表單（`astModelToInput`）。儲存時並不輸出整份文件，而是用正規表示式比對區塊標頭，再掃描右大括號，由此在文字中找到路由的程式碼區塊，然後根據表單寫出新的內容，並保留舊程式碼區塊中表單不認識的設定（`keepRouteSettingsOutsideForm`）。使用者輸入時，另一個函式輸出預覽（`routeDslPreview`）。

這一設計有三個特點與下文有關。同一份模型設定清單在許多地方手工重複：Go 型別、TypeScript 型別、到表單的複製，以及兩個輸出函式。`MODEL` 陳述式被視為表單已知的內容，因此會整體替換，表單缺少什麼，什麼就消失。而文字搜尋用另一種語言重複了詞法分析器的一部分。

## 5. 缺陷的發現與歷史重建

![四個案例的時間軸](../figures/fig02_timeline.png)

*圖 2. issue、拉取請求、審查和合併，時間為 UTC。每一列是一個案例，而不是同一序列中的一步。來源：[evidence/timeline.csv](../evidence/timeline.csv)。*

| 案例 | 發現者 | 根本原因 | 為何沒有被注意到 |
| --- | --- | --- | --- |
| A | Zi-Yi-Ming，透過比較往返轉換前後的配置 | Go 的語法樹、剖析器、編譯器和反編譯器都缺少該設定 | 剖析器忽略未知選項，往返轉換也不報告任何內容 |
| B | 作者，沿著 A 的設定一路查到 Dashboard | TypeScript 型別、到表單的複製和輸出函式都缺少該設定，而儲存會替換整條陳述式 | 儲存的文字是有效的 |
| C | 作者，在用含大括號的描述測試 B 時發現 | 三處掃描把每個大括號都計入，包括字串和註解中的 | 同一字串中成對的大括號會相互抵消 |
| D | guan404ming，在審查 B 時發現 | 預覽有自己的一份更短的設定清單，並且不寫 `reasoning = false`；儲存則在寫 `mode` 時沒有跳脫 | 從來沒有人比較過預覽和儲存的結果 |

### 5.1 四個缺陷，而不是一條鏈

![各個修復之間的關係](../figures/fig03_relations.png)

*圖 3. 案例之間的關係。只有黑色箭頭表示技術依賴。*

人們很容易把這件事講成一個故事：每個缺陷引出下一個。證據並不支持這種說法。我們區分六種關係。

- **直接原因。** 每個案例都有自己的直接原因，見上表。四個原因中沒有一個導致另一個。
- **獨立的缺陷。** 無論有沒有 A，B 都會遺失 `rung`，因為 Go 一側一直保留它。C 會損壞從未提到模型設定的文件。D 錯誤顯示了 `mode` 和 `lora`，而 A 和 B 都不涉及它們。
- **被另一個缺陷掩蓋。** 只要 Go 剖析器先丟掉 `reasoning_description`，Builder 對它的遺失就看不出來。A 使 B 的後一半變得可以觀察，但並沒有造成它。
- **在其他工作中發現。** C 是在測試 B 時發現的，D 是在審查 B 時發現的。這說明它們如何被發現，而不是它們為何存在。
- **共同的弱點。** 在 A、B 和 D 中，同一份清單在多處手工維護。在 C 中，詞法分析器的規則用第二種語言重複了一遍。弱點是相同的：同一份知識存在兩份。
- **依賴與文字衝突。** B 的 `reasoning_description` 部分需要 A。D 用 wilsonwu 的拉取請求 [#9250](https://github.com/vllm-project/semantic-router/pull/9250) 中的函式輸出權重。B 還兩次與同一幾行上的其他改動衝突，一次是 #9250，一次是 D。這些衝突與因果無關。

我們最初記錄的是 B 與 C 之間有衝突。重新執行合併後發現這是錯誤的。C 的修補檔可以乾淨地應用到 B 的第一個版本；衝突來自 #9250，它在差不多同一時間合併到了同一個檔案。

### 5.2 更早的貢獻

DsThakurRawat 最先為 A（[#8979](https://github.com/vllm-project/semantic-router/pull/8979)）和 B 的 `rung` 部分（[#9015](https://github.com/vllm-project/semantic-router/pull/9015)）提交了拉取請求，獨立重現了 `rung` 的遺失，並為了更完整的修復關閉了這兩個請求。#8979 沒有涵蓋候選迭代。Zi-Yi-Ming 報告了 A，受理了 B 和 C，並建議把共享序列化函式與 B 分開處理。guan404ming 提出了引出 D 的意見，並建議使用共享函式。Bevisy 根據原始碼確認了 D。[references/upstream.md](../references/upstream.md) 為每一項都給出了連結。

## 6. 形式化模型與數學分析

![各種轉換](../figures/fig04_pipeline.png)

*圖 4. 一次編輯依次經過的轉換。儲存既接收表單，也接收舊文字。*

### 6.1 定義

設 *C* 為已載入配置的集合，*T* 為 DSL 文字的集合，*A* 為語法樹的集合，*J* 為 JSON 文件的集合，*F* 為表單狀態的集合。各個轉換為

```math
\begin{aligned}
\mathrm{Dec}&: C \to T, & \mathrm{Par}&: T \to A \cup \{\bot\}, & \mathrm{Jsn}&: A \to J, & \mathrm{Opn}&: J \to F,\\
\mathrm{Sav}&: T \times F \to T, & \mathrm{Prv}&: F \to T, & \mathrm{Com}&: A \times C \to C .
\end{aligned}
```

⊥ 表示被拒絕的文字，Com 包含與基礎配置的合併。投影 *π* 把配置、語法樹或表單對映為帶有九項設定的模型引用清單。編輯是作用於表單的函式 *e*。當 *π*(*e*(*f*)) = *π*(*f*) 時，稱這次編輯是*無關的*。我們希望滿足四個性質：

```math
\begin{aligned}
\text{round trip:}\quad & \pi(\mathrm{Com}(\mathrm{Par}(\mathrm{Dec}(c)), c)) = \pi(c)\\
\text{unrelated edit:}\quad & \pi(\mathrm{Par}(\mathrm{Sav}(t, e(f)))) = \pi(\mathrm{Par}(t)), \quad f = \mathrm{Opn}(\mathrm{Jsn}(\mathrm{Par}(t)))\\
\text{preview:}\quad & \pi(\mathrm{Par}(\mathrm{Prv}(f))) = \pi(\mathrm{Par}(\mathrm{Sav}(t, f)))\\
\text{stability:}\quad & R(R(c)) = R(c), \quad R(c) = \mathrm{Com}(\mathrm{Par}(\mathrm{Dec}(c)), c)
\end{aligned}
```

四行依次為往返、無關編輯、預覽和穩定性。

### 6.2 比率

*N*<sub>expected</sub> 是所有被測文件（包括被拒絕的文件）中已設定的值的總數。*N*<sub>tested</sub> 是文件數，*N*<sub>comparable</sub> 是預覽和儲存都能剖析的路由數。

```math
L = \frac{N_{\mathrm{lost}}}{N_{\mathrm{expected}}},\quad
A = \frac{N_{\mathrm{altered}}}{N_{\mathrm{expected}}},\quad
P = \frac{N_{\mathrm{rejected}}}{N_{\mathrm{tested}}},\quad
D = \frac{N_{\mathrm{divergent}}}{N_{\mathrm{comparable}}},\quad
R = \frac{N_{\mathrm{newly\ failing}}}{N_{\mathrm{passing\ before}}}
```

*L* 和 *A* 不包括不可讀的值，這些值另行列出。因此，較低的 *L* 可能掩蓋較高的 *P*，第 11.2 節就有這樣的例子。

### 6.3 後面的步驟無法修復什麼

**命題 1。** 設 *h* 是集合 *X* 上的函式，*x* 和 *y* 是兩個元素，滿足 *h*(*x*) = *h*(*y*) 且 *π*(*x*) ≠ *π*(*y*)。那麼不存在函式 *g*，使得 *π*(*g*(*h*(*z*))) = *π*(*z*) 對 *X* 中所有 *z* 都成立。

*證明。* 假如存在這樣的 *g*，則 *π*(*x*) = *π*(*g*(*h*(*x*))) = *π*(*g*(*h*(*y*))) = *π*(*y*)，矛盾。

把它用於 B，取 *h* = Opn。修復之前，兩條只有 `rung` 不同的陳述式會得到相同的表單。新的 `MODEL` 陳述式只根據表單計算，所以無論怎樣修改輸出函式都無法還原 `rung`，到表單的複製也必須修改。該命題假設 *g* 只能看到 *h*(*z*)。儲存還會接收舊文字，因此原則上還有另一種修復方法：從舊文字中取回缺少的設定。Builder 對表單之外的設定就是這樣做的。但對於使用者可以重新排序的模型清單，這需要一條規則來說明哪個舊模型對應哪個新模型。

**命題 2。** 設 *s* 是從一個模型條目到文字的確定性函式，並設預覽和儲存都把清單 *m* 輸出為 `MODEL` 後接 *s*(*m*<sub>1</sub>), …, *s*(*m*<sub>n</sub>)，且分隔符相同。如果沒有條目的名稱為空白，那麼兩條陳述式相等。

*證明。* 兩者是同一個清單的同一個函式。

關於空白名稱的條件是必要的，因為預覽會略去這樣的條目，而儲存不會。該命題**沒有**說這條陳述式是正確的。如果 *s* 遺漏某項設定，兩者都會遺漏。D 之後、B 之前的版本 `30a3b21f6` 就是一個例子（第 11.3 節）。所以預覽性質與無關編輯性質相互獨立，各自需要單獨的測試。

**重複的往返轉換。** 如果 *R* 去掉一組固定的設定並保留其餘設定，那麼 *R*(*R*(*c*)) = *R*(*c*)。損失在第一次往返後就已全部發生，不會繼續增加。這是對程式碼的一個預測，由第 11.5 節檢驗。

## 7. 修復方案

**A，#9011。** 在 Go 語法樹、它的 JSON 形式、剖析器、編譯器和反編譯器中加入該設定，模型引用和候選迭代都包括在內。當迭代列出的模型與路由相同時，`Decompile` 會省略 `MODEL` 陳述式。修復之後，只有描述也相同時才會省略。

**B，#9178。** 在三個位置加入兩項設定：型別宣告、`astModelToInput` 和輸出函式。共 {{sz.B.added}} 行生產程式碼。第一個版本只在儲存中輸出它們。D 合併之後，這兩條輸出陳述式移入共享函式，預覽也隨之得到了這兩項設定。

![掃描器](../figures/fig05_scanner.png)

*圖 5. 修復後掃描的各個狀態。*

**C，#9246。** 用一個函式 `findBlockClose` 取代三份大括號計數程式碼，它會跳過字串（包括其中的跳脫）和行註解。它是只回答一個問題的掃描器：程式碼區塊在哪裡結束。它不是剖析器：不尋找區塊標頭，不檢查語法，也不會發現種類錯誤的括號。

**D，#10250。** 把輸出單個模型的程式碼移入 `serializeModelRef`，儲存和預覽都呼叫它，並像其他字串一樣對 `mode` 進行跳脫。

![D 之前與之後](../figures/fig06_corrected.png)

*圖 6. 用一個輸出函式取代兩個。設定清單在型別和到表單的複製中仍然存在。*

| 修復 | 生產檔案 | 新增行數 | 刪除行數 |
| --- | ---: | ---: | ---: |
| A | {{sz.A.files}} | {{sz.A.added}} | {{sz.A.removed}} |
| B | {{sz.B.files}} | {{sz.B.added}} | {{sz.B.removed}} |
| C | {{sz.C.files}} | {{sz.C.added}} | {{sz.C.removed}} |
| D | {{sz.D.files}} | {{sz.D.added}} | {{sz.D.removed}} |

## 8. 實驗設定

**被測程式碼。** 我們不加修改地執行上游自己的程式碼。對每個版本，把它的 Go 套件 `pkg/dsl` 與一個讀取請求並寫出回答的小程式一起編譯，並把它的 Dashboard 模組打包給 Node 使用。被測函式就是應用程式呼叫的函式。合併後的狀態是上游 `main` 的 `2637c030b`。「全部修復」指這一狀態加上 #9178 的 `9f4cf1b89`。

**兩種比較。** 修復前後的版本反映使用者當時實際使用的程式碼，但其中也包含上游的其他改動。只有第 12 節的消融實驗在同一基礎上增減四個修補檔，才能單獨考察一個修復。

**判定依據。** 生成器先把文件建構成資料結構，再用自己的輸出函式輸出，並記錄每個值和每個程式碼區塊的邊界。預期結果來自這裡，而不是來自被測程式碼。在 EXP-11 中，Go 剖析器對全部 {{pb.readable}} 份可讀文件的解讀與生成器的意圖完全一致（{{pb.misread}} 處差異），並拒絕了全部 {{pb.invalid}} 份無效文件。

| | 實驗 | 結果 |
| --- | --- | --- |
| EXP-01 | 已公開的重現步驟；在舊原始碼上執行每個修復的測試 | PASSED |
| EXP-02 | Go 中模型引用的 YAML 往返轉換 | PASSED |
| EXP-03 | 七類無關編輯 | PASSED |
| EXP-04 | 設定的組合，預覽與儲存的對比 | PASSED |
| EXP-05 | 字串與跳脫 | PASSED |
| EXP-06 | 程式碼區塊邊界 | PASSED，有 {{bl.after.C.headerNotFound}} 個區塊標頭未找到 |
| EXP-07 | 數字 | PASSED |
| EXP-08 | 整條路由的預覽與儲存對比 | 模型部分 PASSED，條件部分 FAILED |
| EXP-09 | 1 到 100 次往返轉換 | PASSED |
| EXP-10 | Go 與 TypeScript 對比 | PASSED |
| EXP-11 | {{pb.documents}} 份生成的文件 | **FAILED**，涉及 {{pb.after.valid.share}} 的有效文件和 {{pb.after.boundary.share}} 的邊界文件 |
| EXP-12 | 上游儲存庫各配置中的模型引用 | PASSED |
| EXP-13 | 瀏覽器中的真實 Builder | PASSED |
| EXP-14 | 消融 | PASSED |
| EXP-15 | 變異測試 | PASSED |
| EXP-16 | 執行時間與記憶體 | PASSED |
| EXP-17 | 迴歸檢查 | PASSED |
| EXP-18 | 仍然存在的缺陷 | {{rs.candidates}} 個中有 {{rs.left}} 個可重現 |

PASSED 表示結果達到計畫中的標準。FAILED 表示沒有達到，第 15 節解釋原因。

**環境。** 一台筆記型電腦，Intel Core i9-9880H，16 個執行緒，16 GB 記憶體，macOS 14.2.1，Go 1.25.14，Node 25.9.0，Python 3.12.9。所有工具的版本見附錄 D。

**統計。** 網格對其列出的取值是完整的，因此結果是計數，不給區間，也不做檢驗。隨機語料是從我們的生成器中抽取的樣本，其比率附有 95% Wilson 區間 [25]，該區間描述的是生成器，而不是真實使用者的配置。同一份文件執行兩次只計一次。

## 9. 資料集說明

| 母體 | 規模 | 型別 | 用於 |
| --- | ---: | --- | --- |
| 歷史矩陣，七項設定，**不**包括 `rung` 和 `reasoning_description` | {{pv.matrix.n}} | 完整網格 | EXP-04 |
| 含這兩項設定的歷史相容性測試案例 | {{pv.compatibility.n}} | 完整網格 | EXP-04 |
| 新網格，全部九項設定 | {{pv.grid.n}} | 完整網格 | EXP-04 |
| 歷史字串 | {{st.historical.n}} | 清單 | EXP-05 |
| 隨機字串 | {{st.random.n}} | 樣本 | EXP-05 |
| YAML 決策，模型引用與候選迭代 | {{be.cases}} + {{be.iterCases}} | 完整網格 | EXP-02 |
| EXP-11 的文件：有效、邊界、無效 | {{pb.valid}} + {{pb.boundary}} + {{pb.invalid}} | 樣本，{{pb.seeds}} 個種子 | EXP-11 |
| 消融實驗的配置 | {{ab.n}} | 樣本 | EXP-14 |
| 上游儲存庫中互不相同的配置 | {{rw.unique}} | 普查 | EXP-12 |

歷史母體產生於 #10250 和 #9178 的工作中，我們按照其說明重新建構。它們與新網格有重疊，因此我們從不把它們相加。生成的文件包含配方（recipe）、訊號、路由、註解、多行字串、跳脫、Unicode 和全部九項設定，比真實檔案密集得多。

**納入範圍。** 本報告研究模型引用的九項設定以及它們周圍的路由文字。涉及模型引用、路由程式碼區塊的尋找，或路由的名稱、描述、優先順序或條件的實驗和候選缺陷，屬於這一範圍。在此範圍內，我們報告所發現的每一種失敗。其他設定不在範圍之內。EXP-03、EXP-08 和 EXP-11 在語法樹中比較它們，作為 Builder 編輯的對照；除此之外，本報告不對它們作任何論斷。這不是該專案全部缺陷的完整清單。

**真實配置。** 我們取上游 `main` 中全部 {{rw.yaml}} 個含有決策的 YAML 檔案和全部 {{rw.dsl}} 個 DSL 檔案。載入器拒絕單獨載入其中 {{rw.notLoaded}} 個 YAML 檔案，多數是因為它們是片段、範本，或用於測試無效檔案的輸入。去重之後剩下 {{rw.unique}} 份，共有 {{rw.decisions}} 個決策和 {{rw.references}} 個模型引用。

*表 1. 專案自己的配置使用每項設定的頻率，按模型引用計。*

| 設定 | 引用數 | 佔比 |
| --- | ---: | ---: |
{{rows:distribution}}

B 所遺失的兩項設定是最少見的兩項。這些檔案是範例、測試和部署範本。我們沒有私有部署的資料。

## 10. 評估指標

第 6.2 節定義了各個比率。另外使用四個術語。

- 如果一份文件的每個已設定的值都得到保持，也沒有多出任何值，則稱它*完好*。
- 如果文字能夠剖析而模型引用不同，則稱改變是*靜默的*。被拒絕的文字單獨統計，因為使用者會看到錯誤。
- 如果儲存的文字不包含某次編輯，則稱這次編輯*被丟棄*。
- 如果一個測試在變異體上失敗而在未修改的程式碼上通過，則稱它*發現*了該變異體。

當 Go 語法樹中的值相同時，兩個值就相等，因此寫法無關緊要。數字按雙精度浮點數比較。

## 11. 主要結果

### 11.1 重現與後端往返轉換（RQ1）

在舊程式碼上，已公開的重現步驟共執行 {{rep.before.n}} 次，都出現了所報告的故障；在修復後的程式碼上執行 {{rep.after.n}} 次，全部正確。每個修復自帶的測試在修復前的原始碼上都會失敗：

*表 2. 每個拉取請求所修改的測試檔案中的測試，分別在修復前後的原始碼上執行。*

| 案例 | 修復 | 之前 | 之後 | 測試數 | 之前失敗 | 之後失敗 |
| --- | --- | --- | --- | ---: | ---: | ---: |
{{rows:own}}

在 {{be.cases}} 個決策的 YAML 往返轉換中，沒有 A 的程式碼遺失了 {{be.refs.without.expected}} 個已設定的值中的 {{be.refs.without.lost}} 個。它們正是全部 {{be.refs.without.rd}} 條描述，除此之外沒有別的。在候選迭代中，{{be.iter.without.expected}} 個值遺失了 {{be.iter.without.lost}} 個，同樣恰好是全部描述。有了 A，沒有值遺失、改變或多出。原本省略的描述仍然省略。

![各步驟中每項設定的遺失比例](../figures/fig07_losses.png)

*圖 7. 在可以讀取的文字中，已設定的值遺失的比例。資料：EXP-02、EXP-04。*

每個步驟遺失的恰好是它那份手寫清單所缺少的設定。預覽遺失了一半的 `reasoning` 值，即所有明確寫出的 false。這支持 RQ1 的假設。

### 11.2 無關編輯（RQ2）

我們在 {{ed.docs}} 份文件中各開啟一條路由，提高其優先順序，然後儲存。

*表 3. 優先順序編輯的結果。前三欄計數為文件數，後四欄為已設定的值的數量。*

| 狀態 | 版本 | 無法剖析 | 靜默改變 | 完好 | 遺失 | 改變 | 不可讀 | 全部值 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:edits}}

![優先順序編輯的結果](../figures/fig08_edits.png)

*圖 8. 同樣的計數，以文件計。A 在這裡沒有作用，因為這些文件一開始就是 DSL 文字，而它加入的設定會在表單中遺失。*

修復之前，大多數編輯會破壞文件，使用者能看到錯誤。C 消除了幾乎所有這類錯誤，而**靜默**改變的數量從 {{ed.before.C.silent}} 上升到 {{ed.before.D.silent}}。這些遺失不是 C 造成的，而是此前被錯誤掩蓋了。只有 B 能消除它們。應用全部修復之後，七類共 {{ed.after.runs}} 次編輯中，沒有一次產生不可讀的文字或改變模型引用。在 {{ed.docs}} 份文件中，有 {{ed.after.notApplied}} 份的優先順序編輯根本沒有生效，原因見第 15 節。

### 11.3 預覽與儲存的文字（RQ3、RQ5）

*表 4. 預覽與儲存的對比。「文字相同」比較 MODEL 陳述式，「引用相同」比較 Go 剖析器從中讀出的內容。*

| 母體 | 狀態 | 測試案例 | 文字相同 | 兩者可讀 | 引用相同 | 預覽被拒 | 儲存被拒 | 預覽遺失的值 | 儲存遺失的值 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:preview}}

![預覽與儲存的對比](../figures/fig09_preview.png)

*圖 9. 預覽與儲存的一致程度。資料：EXP-04、EXP-08。*

在 D 之前，{{pv.matrix.n}} 個歷史測試案例中有 {{pv.before.D.matrix.sameText}} 個的預覽與儲存文字相同，與 #10250 所述一致。在新網格中，不一致率為 *D* = {{pv.differ}} / {{pv.before.D.grid.comparableAST}} = {{pv.differ.share}}。在 {{rt.routes}} 條隨機路由上，可比較的 {{rt.before.D.comparable}} 條中有 {{rt.before.D.models}} 條不一致，即 {{rt.differ.share}}（區間 {{rt.differ.ci}}）。D 之後，所有母體中的不一致率都為零。

標為「D 之後」的列說明了為什麼一致還不夠。在全部 {{pv.before.B.grid.sameAST}} 個測試案例中，預覽與儲存都一致，而兩者都遺失了 {{pv.lostAfterD}} 個值，全部是 `reasoning_description` 或 `rung`。B 之後沒有任何遺失。

歷史矩陣不改變這兩項設定。它在 B 之後仍然通過，說明 B 沒有影響另外七項。但它不能作為這兩項新設定的證據，這方面的證據來自相容性測試案例和新網格。

### 11.4 尋找程式碼區塊的結尾（RQ4）

*表 5. `findBlock` 在 {{bl.documents}} 份有效文件中為 {{bl.blocks}} 個程式碼區塊找到的結尾。*

| 狀態 | 程式碼區塊 | 正確 | 太短 | 太長 | 未找到結尾 | 未找到區塊標頭 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:blocks}}

生成器與 Go 詞法分析器在全部 {{bl.goAgreesWithGenerator}} 份文件上一致。有 {{bl.blocksWithSpecialBraces}} 個程式碼區塊的字串或註解中含有大括號，其餘 {{bl.before.C.plainBlocks}} 個的結尾從未出錯，但有 {{bl.before.C.plainNotFound}} 個沒有找到區塊標頭。C 之後，凡是找到區塊標頭的程式碼區塊，結尾都正確。在 {{xl.soup}} 個隨機詞元序列中，Go 詞法分析器接受 {{xl.soup.accepted}} 個，TypeScript 掃描與它每次都一致。因此，RQ4 對程式碼區塊的結尾成立，但對開頭不成立：C 沒有改變尋找區塊標頭的方式。

在 {{ml.documents}} 份格式錯誤的文件中，Go 拒絕了 {{ml.rejected}} 份。舊掃描給出了 {{ml.before.spanGiven}} 個結尾，其中 {{ml.before.spanStillRight}} 個正確。新掃描給出 {{ml.after.spanGiven}} 個，全部正確，並拒絕了其餘 {{ml.after.refused}} 個。

### 11.5 字串、數字與重複轉換

![字串](../figures/fig10_strings.png)

*圖 10. 寫入 `mode` 再讀回的字串。資料：EXP-05。*

*表 6. 讀回後不變、被拒絕或變成另一個字串的數量。*

| 取值 | 寫入位置 | 被測數量 | 相同 | 被拒絕 | 另一字串 |
| --- | --- | ---: | ---: | ---: | ---: |
{{rows:strings}}

三個歷史計數，即 {{st.historical.before.rejected}} 個被拒絕、{{st.historical.before.different}} 個不同、修復後 {{st.historical.after.same}} 個正確，與 #10250 所述完全一致。預覽會略去模型名稱為空白的列，因此歷史取值中的 {{st.historical.blank}} 個和隨機取值中的 {{st.random.blank}} 個不會出現在預覽中。

權重另有一處故障。JavaScript 用指數形式輸出很小和很大的數，而 DSL 沒有這種寫法。在 {{wt.random}} 個隨機權重中，#9250 之前的儲存有 {{wt.save9250.random.rejected}} 個無法讀回，D 之前的預覽也有同樣的 {{wt.previewD.random.rejected}} 個。此後每個權重都精確無誤。

![重複的往返轉換](../figures/fig11_drift.png)

*圖 11. 經過最多 100 次往返轉換後保留的值。各條線都是水平的。資料：EXP-09。*

*表 7. 每種情況在 200 個測試案例上的重複往返轉換。在 1、2、5、10、25、50 和 100 次時，各項計數都相同。*

| 迴圈 | 狀態 | 值 | 遺失，1 次 | 遺失，100 次 | 不可讀，1 次 | 不可讀，100 次 | 完好，1 次 | 完好，100 次 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:repeat}}

所有損害都在第一次轉換中發生，與第 6.3 節的預測一致。兩種語言各自輸出了 {{xl.references}} 個隨機模型引用，Go 從兩邊讀回的 {{xl.equal}} 個全部相等，其中 {{xl.spelling}} 個寫法也相同。

### 11.6 生成的文件（RQ2、RQ7）

EXP-11 在 {{pb.documents}} 份文件中各編輯一條路由，並檢查五個性質：編輯生效、文字可以剖析、模型引用保持、其他內容保持，以及預覽與儲存給出相同的引用。

*表 8. 至少違反一個性質的文件，按種子列出。*

| 種子 | 有效 | 之前失敗 | 之後失敗 | 邊界 | 之前失敗 | 之後失敗 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:seeds}}

有效文件的失敗率從 {{pb.before.valid.share}}（{{pb.before.valid.ci}}）降到 {{pb.after.valid.share}}（{{pb.after.valid.ci}}）。每份邊界文件都特意含有一個不尋常的特徵，其失敗率從 {{pb.before.boundary.share}} 降到 {{pb.after.boundary.share}}（{{pb.after.boundary.ci}}）。**「不再有失敗」的假設被否定。** 剩下的每個失敗都有可以從輸入中看出的原因：

*表 9. 應用全部四個修復後的失敗，按解釋它們的文件特徵列出。*

| 特徵 | 發生的情況 | 文件 |
| --- | --- | ---: |
{{rows:causes}}

在 {{pb.after.references}} 份文件中，模型引用在沒有報錯的情況下改變：同一配方中*另一條*路由的多行描述含有 Windows 換行字元，儲存後變成了 Unix 換行字元。對 RQ2 來說，這意味著修復之後嚴格的答案仍然是「能」，至少在這種罕見的情況下如此。

### 11.7 專案自己的配置（RQ7）

沒有 A 時，{{rw.unique}} 份配置的往返轉換遺失了 {{rw.without.expected}} 個值中的 {{rw.without.lost}} 個，即僅有的三條描述，都在同一個檔案中。有了 A 就沒有遺失。{{rw.with.intact}} 份配置完好。另外兩份是沒有 `modelRefs` 的測試檔案，它們從候選迭代中得到一個模型。專案文件說明了這一行為。

接著，我們在 {{rw.sources}} 份文字中提高每條路由的優先順序，共 {{rw.edits}} 次編輯。在 B 之前，{{rw.b.beforeB.documentsWithFailure}} 份文字中的 {{rw.b.beforeB.failedEdits}} 次編輯遺失了 {{rw.b.beforeB.expected}} 個值中的 {{rw.b.beforeB.lost}} 個。這裡包括文件中的所有值，每次編輯都重新計數。B 之後沒有遺失。在 {{rw.edits}} 次編輯中，D 之前預覽有 {{rw.b.beforeAll.previewDiffers}} 次與儲存不同，之後為 {{rw.b.afterB.previewDiffers}} 次。這些檔案中沒有任何大括號會干擾舊掃描。C 對使用者自己撰寫的文字有意義，對這些範例則沒有影響。

### 11.8 瀏覽器與迴歸（RQ6）

*表 10. Builder 瀏覽器測試通過的次數，使用 Chromium、真實的 Builder 和真實的 Go 編譯器。*

| 程式碼樹 | C 的測試 | D 的測試 | B 的測試 |
| --- | ---: | ---: | ---: |
{{rows:browser}}

每個測試在缺少對應修復時都會失敗，並出現所報告的症狀；有了修復就會通過。應用全部修復後的 {{br.int.runs}} 次執行全部通過。第一輪是在繁忙的機器上進行的，20 次執行中有三次達到 30 秒的時限，當時開發伺服器正在編譯第一個頁面。我們重新執行了這兩種配置，表中是第二輪的結果。這些測試中只有 Dashboard 的登入、設定和無關的 API 呼叫由固定的回答代替。

*表 11. 有無 B 時對整個專案的檢查。*

| 檢查 | `main` | `main` 加 B |
| --- | --- | --- |
{{rows:regression}}

有一個 Go 測試被跳過，因為它需要這台機器上沒有的 Helm。在第一次平行執行中，`main` 上有 {{rg.main.unit.firstFailed}} 個單元測試逾時，加上 B 後有 {{rg.int.unit.firstFailed}} 個。單獨執行時全部通過。Prettier 想要修改的 {{rg.main.format}} 個檔案和超出的大小預算在 `main` 上同樣存在。迴歸率為 *R* = 0。B 增加了 {{rg.new}} 個測試。Go 測試在 `main` 上和加上 B 後結果相同，B 沒有修改任何 Go 檔案。使用專案設定的 `golangci-lint` 2.13.2 在 `main` 的 `pkg/dsl` 和 `pkg/config` 中沒有回報任何問題。

| | 結論 |
| --- | --- |
| RQ1 | 得到支持。每個步驟遺失的恰好是它自己的清單所缺少的設定。 |
| RQ2 | 修復之前能。修復之後，EXP-03 的 {{ed.after.runs}} 次編輯支持該假設，而 EXP-11 中 {{pb.after.references}} 份含 Windows 換行字元的文件**否定**了它。 |
| RQ3 | 在 D 之前，網格測試案例中佔 {{pv.differ.share}}，隨機路由中佔 {{rt.differ.share}}。 |
| RQ4 | 對程式碼區塊的結尾得到支持。區塊標頭是另一個問題。 |
| RQ5 | 對模型引用得到支持。{{rt.routes}} 條路由中仍有 {{rt.after.B.when}} 條的條件不同。 |
| RQ6 | 得到支持。 |
| RQ7 | {{rs.left}} 個缺陷或限制，見第 15 節。 |
| RQ8 | 見第 14 節。 |

## 12. 消融研究

### 12.1 十六種組合

{{ab.n}} 份隨機配置各自走完全程：反編譯、在 Builder 中開啟、提高優先順序、儲存、編譯、合併。所有變體使用同一基礎，因此只有所列的修復不同。

*表 12. 按所應用的修復列出的結果。最後三欄分別統計值、值和配置。*

| 修復 | 完好 | 靜默改變 | 被拒絕 | 編輯被丟棄 | 遺失的值 | 不可讀的值 | 預覽不同 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:ablation}}

![消融](../figures/fig12_ablation.png)

*圖 12. 按所應用的修復列出的完好配置數。*

- **A、B 和 C 缺一不可。** 只有同時包含這三者的組合才能讓每份配置都完好。
- **A 和 B 相互需要。** 單獨應用 A 時有 {{ab.A.intact}} 份配置完好，單獨應用 B 時有 {{ab.B.intact}} 份，兩者同時應用時有 {{ab.AB.intact}} 份。
- **有 A 而沒有 C 時，不可讀的文字更多**，為 {{ab.A.rejected}} 份，而不是 {{ab.none.rejected}} 份。A 保留下來的描述可能含有大括號，它們會進入舊掃描。
- **D 在這裡沒有改變任何儲存的文字。** 它只影響預覽：沒有它時，{{ab.n}} 份中有 {{ab.none.previewDiffers}} 份不同；有了它就沒有差異。未跳脫的 `mode` 在這裡沒有顯現，因為載入器只接受它的兩個取值。

### 12.2 人為故障

我們在修復後的程式碼中逐一放入 {{mu.n}} 個故障，每次都執行專案的測試和我們的性質檢查。

*表 13. 人為故障、因此失敗的專案測試數，以及我們的性質是否發現。*

| 故障 | 位置 | 失敗的測試 | 被我們的性質發現 |
| --- | --- | ---: | --- |
{{rows:mutants}}

![變異體](../figures/fig13_mutants.png)

*圖 13. 哪些故障被發現，以及由什麼發現。*

在 {{mu.n}} 個故障中，專案的測試發現了 {{mu.unit}} 個，我們的性質發現了 {{mu.prop}} 個。沒有故障只被我們的性質發現。有三個需要說明。

- 「把值為零的 `rung` 當作未設定」 沒有被我們的性質發現，因為按我們的定義，零不是已設定的值。
- 「描述不同時仍省略 `MODEL`」 沒有被我們的網格發現，因為網格中沒有路由與迭代描述不同的決策。專案自己的測試涵蓋了它。
- 「掃描從區塊標頭而不是從大括號開始」 沒有被任何一方發現。這在我們預料之中。修復後的掃描會跳過字串，因此結果相同，這個故障沒有改變任何東西。

## 13. 穩健性與敏感性分析

**種子。** 表 8 分別列出五個種子。修復後的失敗率彼此接近，因此結果不依賴某一個種子。

**密度。** 我們的文件以二分之一的機率設定每個選項。在真實檔案中，設定 `reasoning_description` 的引用佔 {{rw.share.reasoningDescription}}，設定 `rung` 的佔 {{rw.share.rung}}（表 1）。不能把生成文件的比率理解為使用者遇到的比率。真實檔案更能反映頻率：{{rw.sources}} 份文字中有 {{rw.b.beforeB.documentsWithFailure}} 份受到 B 的影響。

**不同的編輯。** EXP-03 的七類編輯對模型引用造成的損害相同。關鍵在於路由被儲存，而不在於改了什麼。

**寫法。** 字串的十八種寫法，包括八進位和 Unicode 跳脫以及換行，在儲存後都保持其值（{{st.literals}} 種中的 {{st.literals.kept}} 種）。

**歷史數字。** 我們重新計算了 #10250 和 #9178 公佈的數字。

| 已公佈 | 本文重新計算 | 是否相同 |
| --- | --- | --- |
| #10250：修復前 30 個單元測試中有 14 個失敗 | {{own.D.total}} 個中的 {{own.D.before.failed}} 個 | 是 |
| #10250：修復前兩個瀏覽器測試都失敗 | 這兩個測試的 4 次執行中通過 0 次 | 是 |
| #10250：瀏覽器測試 20 次執行通過 20 次 | 在含 B 的程式碼樹上，20 次中通過 20 次 | 是，使用的是較晚的程式碼樹 |
| #10250：3,240 個中修復前 54 個相同，修復後全部相同 | {{pv.matrix.n}} 個中的 {{pv.before.D.matrix.sameText}} 個和 {{pv.before.B.matrix.sameText}} 個 | 是 |
| #10250：5,451 個字串中修復前 2,231 個被拒絕、747 個不同，修復後沒有 | {{st.historical.before.rejected}} 個、{{st.historical.before.different}} 個，之後 {{st.historical.after.same}} 個全部相同 | 是 |
| #9178：3,240 個測試案例仍然一致 | {{pv.after.B.matrix.sameText}} | 是 |
| #9178：另外 243 個測試案例一致 | {{pv.after.B.compatibility.sameText}} | 是 |
| #9178：十行生產程式碼 | {{sz.B.added}} | 是 |

## 14. 效能與可擴充性

這台筆記型電腦並不完全空閒。Dashboard 部分開始前的平均負載為 {{pf.load}}，結束後為 {{pf.loadAfter}}。兩種狀態在每次重複中輪流測量，因此它們的比值比單獨的時間更可靠。Go 的記憶體分配不受負載影響。這些是 2026 年 12 月 28 日的歷史測量。執行時間沒有為本版本重新測量。

![執行時間](../figures/fig14_performance.png)

*圖 14. 每次操作的時間中位數與路由中模型數量的關係，以及第 5 至第 95 百分位數。資料：EXP-16。*

*表 14. Dashboard 函式的毫秒數，{{pf.reps}} 次重複的中位數以及第 5 至第 95 百分位數。*

| 操作 | 模型數 | 沒有 B、C、D | 全部修復 | 比值 |
| --- | ---: | ---: | ---: | ---: |
{{rows:time}}

*表 15. `main` 上的 Go 函式。最後兩欄是每次操作的中位數。*

| 操作 | 模型數 | 毫秒 | 分配的 MB | 分配次數 |
| --- | ---: | ---: | ---: | ---: |
{{rows:gotime}}

![記憶體](../figures/fig15_memory.png)

*圖 15. 一次操作分配的記憶體。對於 Dashboard，這是堆積的增長；如果其間執行了垃圾回收，它就是下界，從 1,000 個模型起便是如此。*

**執行時間。** 時間與模型數量成正比。儲存一條有十個模型的路由，沒有這三個修復時需要 {{pf.save.10.before}} 毫秒，有修復時需要 {{pf.save.10.after}} 毫秒。修復後的儲存還為每個模型多寫出兩項設定，因此差異中有一部分是以前缺少的文字。對於 100 個模型，預覽所需的時間是原來的 {{pf.preview.100.ratio}} 倍，因為它現在像儲存一樣跳脫字串並格式化數字，但仍然只需 {{pf.preview.100.after}} 毫秒。尋找程式碼區塊的開銷是原來的 {{pf.findblock.100.ratio}} 倍，因為掃描現在會識別引號和註解。對於十個模型，每項差異都遠小於一毫秒。

**記憶體。** 儲存 10,000 個模型時，堆積增加 {{pf.mem.10000.after}} MB，而不是 {{pf.mem.10000.before}} MB，對應的文字為 {{pf.source.10000}} MB。在 Go 中，剖析佔主要部分：對於同樣的文字，它分配 {{pf.go.parse.10000.bytes}} MB，編譯幾乎沒有增加。修復沒有改變這一點。我們在 2026 年 12 月 29 日又測量了兩次記憶體（[第一次重複](../results/exp16/memory-repeat/summary.json)、[第二次重複](../results/exp16/memory-repeat-2/summary.json)）。Go 的記憶體分配相差不到 2%，堆積增長相差不到 6%，只有一處例外：在第一次重複中，應用全部修復且模型數為 1,000 和 10,000 時，結果分別為 {{pf.memRepeat.1000.after}} 和 {{pf.memRepeat.10000.after}} MB，而不是 {{pf.mem.1000.after}} 和 {{pf.mem.10000.after}} MB。第二次重複又得到了原來的數值。我們沒有查明第一次重複為何不同，因此這些規模下的堆積增長只是粗略數值。

**維護。** 在 D 之前，為模型引用增加一項設定需要修改兩個輸出函式，現在只需修改一個。但仍然必須手工把它加入 Go 語法樹、語法樹的 JSON 形式、剖析器、編譯器、兩個反編譯函式、TypeScript 型別以及到表單的複製程式碼。遺漏其中任何一處，建構都不會失敗。

## 15. 失敗案例與仍然存在的缺陷

在我們測試的版本上，以下問題在應用全部四個修復後仍能重現。它們都不屬於這四個 issue。清單包含我們在第 9 節所述範圍內發現的問題，並不完整。編號與 [EXP-18](../results/exp18/summary.json) 中的相同。

| | 發生的情況 | 位置 |
| --- | --- | --- |
| R1 | 如果候選迭代列出的模型與路由相同，往返轉換會用迭代的 `reasoning`、`effort`、`mode` 和 `weight` 取代路由的對應設定，並丟掉 `rung`；階梯設定因此無法再載入 | Go 反編譯器 |
| R2 | 從 2^63 起的整數權重會寫成剖析器拒絕的形式 | Go 反編譯器 |
| R3, R4, R5 | 未知選項、`reasoning_family` 或帶小數點的 `rung` 會被忽略而沒有提示，儲存後就會消失 | Go 剖析器 |
| R6 | 如果多行字串中的某一行看起來像路由的區塊標頭，編輯會寫入該字串 | Builder |
| R7 | 對有縮排的頂層路由的編輯會被丟棄 | Builder |
| R8 | 如果配方的區塊標頭後面有註解，對其中內容的編輯會被丟棄 | Builder |
| R9 | 如果路由名稱使用了 Dashboard 不會寫出的跳脫，對它的編輯會被丟棄 | Builder |
| R10 | 在配方中編輯會把其字串中的 Windows 換行字元變成 Unix 換行字元 | Builder |
| R11 | 儲存會去掉路由描述首尾的空格 | Builder |
| R12 | 模型清單中的空列會儲存為 `MODEL ""`，而預覽不顯示它 | Builder |
| R13 | 被編輯路由內部的註解會被刪除 | Builder |
| R14 | 大於 2^53 的 `rung` 會被捨入 | JSON、JavaScript |
| R16 | 不是有效 UTF-8 的位元組會變成替換字元 | JSON |
| R17 | 明確寫出的零和空字串會從文字中消失 | Go 語法樹的設計 |
| R18 | 預覽會縮短帶引號的訊號名稱中的空白 | 預覽 |
| R19 | 對來自 `DECISION_TREE` 的路由的編輯會被丟棄 | Builder |

候選缺陷 {{rs.notReproduced}}（第二條 `MODEL` 陳述式會遺失）沒有重現。

其中 R1 最重要。它與 A 為 `reasoning_description` 填補的缺口相同，但對另外五項設定仍然存在。其中四項會在沒有提示的情況下改變已部署的值；缺少 `rung` 時，載入器會拒絕設定。R6 到 R9 解釋了 EXP-11 的大多數失敗。它們有共同的原因：區塊標頭仍然由正規表示式尋找。R13 和 R17 可能是設計中可以接受的限制。對 R6 到 R19，我們直接測試了修改文字的函式。之後我們在 Chromium 中重複了 R6 到 R9、R11 到 R13、R18 和 R19，結果相同。對 R7、R8、R9 和 R19，Builder 甚至顯示「Saved」。對 R10，貼上文字時一般編輯器已把 Windows 換行字元變成 Unix 換行字元，所以這種情況只會出現在純文字備用編輯器中。

**上游狀態。** 我們在 2026 年 12 月 29 日讀取了以下狀態。

| 報告 | 涉及 | 報告人 | 已接受 | 已分派 | 修復 |
| --- | --- | --- | --- | --- | --- |
| [#10438](https://github.com/vllm-project/semantic-router/issues/10438) | R1 | 作者 | 否 | 否 | 未提交 |
| [#10443](https://github.com/vllm-project/semantic-router/issues/10443) | R7、R8、R9、R19：「Saved」提示 | 作者 | 否 | 否 | 未提交 |
| [#10444](https://github.com/vllm-project/semantic-router/issues/10444) | R6、R7、R8、R9：區塊標頭的尋找 | 作者 | 否 | 否 | 未提交 |
| [#10445](https://github.com/vllm-project/semantic-router/issues/10445) | R12 | 作者 | 否 | 否 | 未提交 |
| [#9848](https://github.com/vllm-project/semantic-router/issues/9848) | 未知和拼錯的選項，如 R3 到 R5 | Bevisy | 是 | 是 | Bevisy 的 [#9856](https://github.com/vllm-project/semantic-router/pull/9856)，2026 年 12 月 29 日**已合併** |

作者的四個 issue 是缺陷報告，不是修復。其中提到了本地的試驗性改動；這些改動從未提交，本儲存庫既不包含也不評估它們。#9856 在我們測試的版本之後才合併，我們沒有在它之上執行實驗。因此 R3 到 R5 描述的是 `2637c030b`。其餘條目沒有作為 issue 報告。

**原因。** 我們只從輸入判斷每個原因，不看結果。這樣可以解釋 EXP-11 的全部 {{pb.after.failed}} 個失敗。在 EXP-06 中，全部 {{cs.headers}} 個未找到的區塊標頭，其名稱都使用了 Dashboard 不會寫出的跳脫。在 EXP-08 中，B 之後仍有差異的全部 {{cs.conditions}} 條路由，都在帶引號的名稱中含有會被預覽縮短的空白（[results/causes](../results/causes/summary.json)）。這說明失敗出現在哪裡，但不能證明對程式碼的某項改動會消除它們。

**哪些做法沒有奏效。** 我們自己關於 RQ2 的假設沒有成立。生成器的一個早期版本在含 Windows 換行字元的文件中破壞了自己的多行字串，看起來像是路由器的缺陷，直到我們把它與 Go 剖析器對比才發現。EXP-02 的第一次執行把無害的寫法計為改變。

## 16. 整合與上游貢獻歷史

![#9178 的演變](../figures/fig16_evolution.png)

*圖 16. #9178 的三個狀態。*

B 的拉取請求在 C 和 D 合併之前就已提交，因此必須跟隨它們調整。它的第一個版本 `b5dfb9682` 獲得了四次核准。隨後 #9250 修改了輸出權重的那一行，緊鄰 B 新增的幾行。合併提交 `48f97186f` 解決了這一衝突，並納入了 C；按照專案規則，新的提交會使此前的核准失效。兩位審查者再次核准。之後 D 移動了整個輸出函式。合併提交 `9f4cf1b89` 把 B 的兩條陳述式放入共享函式，核准再次失效。Zi-Yi-Ming、wilsonwu 和 guan404ming 於 2026 年 12 月 28 日核准了這一版本。

2026 年 12 月 29 日，#9178 仍未合併。沒有檢查失敗，它帶有 `pr/blocked` 標籤。我們不預測它是否會合併。

一個審查問題影響了最終的形態。共享輸出函式本可以成為 #9178 的一部分。Zi-Yi-Ming 建議單獨追蹤，於是 D 有了自己的 issue 和拉取請求。這讓兩項改動都保持較小，代價是多了一次合併。

## 17. 效度威脅

**構念效度。** 我們用九項設定代表「配置語義」。路由器是否因此作出不同的路由決定，沒有測試。遺失 `rung` 只影響使用階梯的路由，遺失描述只在選擇器讀取它時才有影響。

**內部效度。** 修復、測試和本研究都由作者完成。為降低這一風險，我們採用與修復沒有共用程式碼的判定依據、以舊版本為對照、使用變異體，並公開全部原始結果。對 DSL 的錯誤理解會同時影響生成器和我們對結果的解讀。Go 剖析器是對此的檢驗。

**版本之間的比較**包含上游的其他改動。因此，表 3 把 #9250 單獨列為一個狀態。只有第 12 節單獨考察了各個修復。

**外部效度。** 這是一個專案和一類缺陷。生成的文件比真實文件密集，而真實檔案是公開的範例。我們無法說明有多少使用者受到影響。

**結論效度。** 某個母體中沒有失敗，並不能說明該母體之外的輸入。區間描述的是生成器。

## 18. 限制

- #9178 尚未合併，其最終形式仍可能改變。
- 所有實驗都在一種作業系統上執行。瀏覽器測試只使用了 Chromium。
- 除 EXP-13 外，Dashboard 的函式在 Node 中執行，而不是在瀏覽器中。
- `reasoning_family` 不在九項設定之內，因為 Go 剖析器不讀取它。
- 本報告不對第 9 節所述範圍之外的設定作任何結論，可能還存在其他缺陷。
- 文獻檢索不是系統性的。

## 19. 未來工作

1. 在 `candidateIterationsCoverModelRefs` 中比較全部設定，而不是三項（R1）。
2. 在包含 #9856 的版本上重複 EXP-18；#9856 會報告未知的 `MODEL` 選項（R3 到 R5）。這樣的報告本會讓 A 立即暴露。
3. 使用 Go 剖析器已經寫入 JSON 語法樹的位置資訊來尋找程式碼區塊，取代正規表示式（R6 到 R9）。
4. 增加一個測試，透過反射填寫模型引用的每個欄位，並讓它走完整條路徑。一旦某項設定在一處加入而在另一處遺漏，它就會失敗。
5. 從 Go 型別生成 TypeScript 型別和到表單的複製程式碼。

## 20. 結論

四個缺陷症狀相似，原因不同。如果視覺化編輯器替換一條它沒有完全理解的陳述式，就會遺失它不理解的內容，而且不作任何提示。在我們測試的所有母體上，四個修復為模型引用的九項設定阻止了這種情況，只有配方中的 Windows 換行字元例外。它們能協同工作，專案的測試沒有一個因此失敗。

有兩點經驗不限於這個專案。與儲存文字一致的預覽，可能與錯誤的文字一致。消除一條錯誤訊息的修復，可能讓其下的靜默遺失顯露出來，因此在可見失敗減少的同時，應該關注靜默失敗的數量。

剩下的工作主要集中在一處：編輯器應該向剖析器詢問程式碼區塊的位置，而不應自己尋找。

## 參考文獻

{{references}}

## 附錄 A. 重現說明

```
npm ci && scripts/verify.sh            # checks every number, table and report against the recorded results
scripts/setup.sh core                  # builds the upstream revisions
experiments/run_all.sh core            # runs EXP-01 to EXP-12, EXP-14, EXP-18 and the causes check
scripts/setup.sh full && experiments/run_all.sh full   # adds the browser, mutation and regression experiments
experiments/exp16.sh memory; experiments/exp16.sh time   # time on a quiet machine
```

[REPRODUCIBILITY.md](../REPRODUCIBILITY.md) 列出了版本、種子、執行時間和磁碟用量。

## 附錄 B. 完整的缺陷時間軸

[evidence/timeline.csv](../evidence/timeline.csv) 包含 30 個事件及其時間、人員和連結。[references/upstream.md](../references/upstream.md) 按版本列出 #9178 的核准記錄。

## 附錄 C. 原始碼級改動分析

| 修復 | 函式或型別 | 改動 |
| --- | --- | --- |
| A | `ModelRef`、`ModelRefJSON`、`rawToModelRef`、`appendModelRef`、`compileCandidateIteration`、`decisionToRoute`、`configModelRefToDSLModelRef`、`modelRefOptions`、`candidateIterationModelRefOptions` | 傳遞 `reasoning_description` |
| A | `candidateIterationsCoverModelRefs` | 同時比較描述 |
| B | `RouteModelInput`、`ASTModelRef` | 宣告兩項設定 |
| B | `astModelToInput` | 複製兩項設定 |
| B | `serializeModelRef` | 輸出兩項設定 |
| C | `findBlockClose`、`blockSpan` | 新增；取代 `findBlock`、`findBlockFromIndex` 和 `mutateBuilderRecipeSource` 中的迴圈 |
| D | `serializeModelRef` | 新增；由 `serializeRouteBody` 和 `routeDslPreview` 呼叫 |

生產程式碼的修補檔在 [integration/patches/](../integration/patches/) 中。

## 附錄 D. 實驗配置

| 種子 | 工具 |
| --- | --- |
| EXP-03: 3001; EXP-05: 5001; EXP-06: 6001; EXP-07: 7001; EXP-08: 8001; EXP-09: 9001; EXP-10: 10001; EXP-11: 11001 到 11005; EXP-14: 14001 | Go 1.25.14, Node 25.9.0, esbuild 0.28.1, Python 3.12.9, matplotlib 3.11.2, Chromium（透過 Playwright） |

[evidence/revisions.txt](../evidence/revisions.txt) 列出完整的提交標識。

## 附錄 E. 迴歸測試清單

| 測試 | 所屬 |
| --- | --- |
| `reasoning_description_roundtrip_test.go` 以及 Go DSL 測試中的改動 | A |
| `editorRoute.test.ts`、`builder-route-model-options.spec.ts` | B |
| `dslMutations.test.ts`、`builderPageRoutingScopeSupport.stringLiterals.test.ts`、`builder-braces-in-strings.spec.ts` | C |
| `editorRoutePreview.test.ts`、`builder-route-preview.spec.ts` | D |
| `dslRouteBlock.test.ts` | 原有測試，作為對照執行 |

## 附錄 F. 歷史與當前的 CI 證據

| 拉取請求 | 上游檢查 |
| --- | --- |
| #9011 | 起初有一個 Go 測試失敗。同一測試在 `main` 上也失敗，由 Xunzhuo 的 [#9021](https://github.com/vllm-project/semantic-router/pull/9021) 修復。最終版本沒有失敗的檢查。 |
| #9246、#10250 | 最終版本沒有失敗的檢查。 |
| #9178 | 在 `9f4cf1b89` 上：10 項檢查通過，2 項中立，49 項跳過，沒有失敗。 |

跳過的檢查屬於該改動沒有涉及的部分。表 11 是我們自己的結果。

## 附錄 G. 負面結果

- EXP-11 沒有達到零失敗（第 11.6 節）。
- EXP-08 中預覽與儲存的條件沒有達到一致（R18）。
- 預期中 B 與 C 的衝突並不存在（第 5.1 節）。
- 候選缺陷 {{rs.notReproduced}} 沒有重現。

## 附錄 H. 資料字典

[results/README.md](../results/README.md) 說明每個結果檔案和每一欄。對本報告中的每個數字，[report/numbers.json](numbers.json) 都給出其數值、單位、分子、分母、來源檔案、被測版本和實驗。

## 附錄 I. 仍然存在的缺陷

第 15 節各條目的最小輸入、觀察到的結果和預期結果都在 [results/exp18/summary.json](../results/exp18/summary.json) 中。

## 附錄 J. 成品完整性

`SHA256SUMS` 涵蓋每個檔案。`scripts/audit.py` 用另一種語言的獨立程式碼根據原始資料列重新計數，`scripts/audit_tables.py` 檢查成稿報告中的數字。[evidence/publication-audit.md](../evidence/publication-audit.md) 記錄最近一次稽核。

**AI 輔助。** 在作者的指導下，使用了 Anthropic 的 AI 模型 Claude 進行程式設計、分析和起草。
