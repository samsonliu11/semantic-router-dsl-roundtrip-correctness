# vLLM Semantic Router 中跨 DSL 往返转换与可视化编辑器的配置语义保持研究

一份独立技术研究报告，也是一项关于四个相关缺陷的实证软件工程案例研究。

Samson Liu，阿尔伯塔大学计算科学专业人工智能方向。版本 1.0.0，2026 年 12 月 29 日。

本文研究的四个修复都由作者本人编写。这项工作没有经过同行评审，阿尔伯塔大学和 vLLM Semantic Router 项目都没有为它背书。

## 摘要

vLLM Semantic Router 用多种形式保存同一份路由配置：YAML、一种文本语言（DSL）、Go 中的语法树、JSON，以及可视化表单的状态。它们之间的每一次转换都可能丢失或改变某项设置。我们研究了四个这样的缺陷及其修复，这些缺陷在 2026 年 12 月 15 日至 2026 年 12 月 25 日之间报告。三个修复已经合并。第四个，即拉取请求 #9178，已获批准，但仍未合并。

我们运行上游九个版本的原始代码（Go 和 TypeScript），输入包括已公开的复现步骤、穷举网格、{{pb.documents}} 份生成的文档，以及上游仓库中能够加载的 {{rw.unique}} 份互不相同的配置。

- **四个缺陷彼此独立。** 它们分别位于不同的步骤：Go 反编译器和编译器（A）、可视化表单（B）、对代码块结尾的查找（C）和预览（D）。没有一个修复能修好另一个案例的缺陷。
- **一次无关的编辑可能在没有报错的情况下改变配置。** 在 {{ed.docs}} 份生成的文档上，修复之前仅仅提高一条路由的优先级，就在 {{ed.before.all.silent}} 份中静默改变了模型设置，在 {{ed.before.all.rejected}} 份中产生了无法读取的文本。四个修复全部应用后，在七类共 {{ed.after.runs}} 次编辑中，两种情况都没有出现。
- **预览与保存的文本不一致**：在两者都能读取的 {{pv.before.D.grid.comparableAST}} 个网格用例中，有 {{pv.differ.share}} 不一致。改用一个共享函数之后，全部 {{pv.after.B.grid.sameAST}} 个用例都一致。
- **一致不等于保持。** 在修复 D 之后、修复 B 之前，预览与保存处处一致，但两者都丢失了同样的 {{pv.lostAfterD}} 个值。
- **缺陷仍然存在。** 本报告列出的 {{rs.candidates}} 个候选缺陷中，{{rs.left}} 个在应用全部四个修复后仍能复现，而且这份清单并不完整。四个后续 issue 仍在上游开放，目前没有修复。在普通的生成文档中，仍有 {{pb.after.valid.share}} 的编辑失败，多数是因为可视化编辑器找不到它应当编辑的代码块。

在项目自己的配置文件中，丢失设置的情况很少：修复 B 之前，{{rw.edits}} 次编辑中有 {{rw.b.beforeB.failedEdits}} 次丢失了值，涉及 {{rw.sources}} 份文本中的 {{rw.b.beforeB.documentsWithFailure}} 份。

## 1. 引言

如果一份配置可以用多种方式编辑，它就必须经得起从一种形式转换到另一种形式再转换回来。在 vLLM Semantic Router 中，运维人员可以编写 YAML、编写 DSL，也可以在 Dashboard 的表单（称为 Builder）中填写。每次导入、编辑和部署时，项目都会在这些形式之间转换。

下面是最小的例子。一条路由包含这条语句：

```
MODEL "qwen3-8b" (reasoning = false, reasoning_description = "Prefer fast, direct answers.", rung = 1)
```

运维人员在 Builder 中打开这条路由，只修改优先级，然后保存。修复之前，保存的文本变成：

```
MODEL "qwen3-8b" (reasoning = false)
```

系统没有任何提示。文本合法，配置能够加载，但这个模型失去了它在路由阶梯上的位置，也失去了模型选择器可能读取的描述。

四个 issue 描述了这类故障。我们用字母指代它们。

| 案例 | Issue | 修复 | 出了什么问题 | 2026 年 12 月 29 日的状态 |
| --- | --- | --- | --- | --- |
| A | [#8978](https://github.com/vllm-project/semantic-router/issues/8978) | [#9011](https://github.com/vllm-project/semantic-router/pull/9011) | YAML 到 DSL 再到 YAML 的往返转换丢失 `reasoning_description` | 已合并 |
| B | [#9013](https://github.com/vllm-project/semantic-router/issues/9013) | [#9178](https://github.com/vllm-project/semantic-router/pull/9178) | 在 Builder 中保存会丢失 `reasoning_description` 和 `rung` | **未合并**，已批准 |
| C | [#9174](https://github.com/vllm-project/semantic-router/issues/9174) | [#9246](https://github.com/vllm-project/semantic-router/pull/9246) | 字符串和注释中的花括号干扰对代码块结尾的查找 | 已合并 |
| D | [#10102](https://github.com/vllm-project/semantic-router/issues/10102) | [#10250](https://github.com/vllm-project/semantic-router/pull/10250) | 预览显示的 `MODEL` 语句与实际保存的不同 | 已合并 |

B 是主要案例。它的丢失过程经过代码中的四个位置，但这是一个缺陷，我们只计一次。

**贡献。** 根据源代码、issue 和评审记录重建了四个缺陷，并把因果关系与巧合分开。一个小型形式化模型，说明哪些转换可以在哪一步修复。十八项实验，用独立的生成器检验每个版本的原始代码，并覆盖四个修复的全部 {{ab.combinations}} 种组合。一份并不完整的剩余缺陷清单。我们不声称方法是新的。我们的文献检索不是系统性的。

## 2. 相关工作

**往返转换。** 透镜 [1] 和 Boomerang [2] 从同一份描述构造转换的两个方向，并用定律规定往返之后必须保持什么。Czarnecki 等人 [3] 综述了各领域中的这类双向变换。往返工程让模型与代码保持同步 [4, 5]。路由器采用的是更传统的设计：每个方向都由人手工编写。我们的往返性质接近透镜的一条定律：把未经修改的视图写回，不应改变任何内容。

**打印器与解析器。** 可逆语法描述 [6] 和 FliPpr [7] 从同一来源导出解析器和打印器，Narcissus [8] 导出经过验证的编码器和解码器。CompCert [9] 和经过验证的解析器 [10] 证明了整个编译器或解析器的语义保持。修复 D 朝这个方向迈出了一小步：两个打印函数变成了一个。它没有导出任何东西，也没有证明任何东西。

**配置错误。** 许多现场故障来自配置错误 [11, 13]，而系统常常不加提示地接受它们 [12]。在我们的案例中，犯错的是工具，而不是用户。关于模式演化 [14] 和软件升级 [15] 的研究讨论了一种相关的故障：一方认识了新字段，另一方却没有。B 正是这样产生的。

**测试。** 我们使用随机生成和失败输入约减 [16, 20, 21]、两种实现之间的比较 [17]、用多次运行之间的关系代替完整规格 [18, 19]，以及变异测试 [22, 23]。我们自己的生成器构造了文档，因此知道正确答案，由它充当判定依据。报告遵循案例研究的指南 [24]。

## 3. 问题表述

*已设置的值*是一个模型引用中的某项设置，它在 Go 语法树中不同于“未设置”。我们跟踪九项：模型名称、`reasoning`、`effort`、`mode`、`reasoning_description`、`lora`、`param_size`、`weight` 和 `rung`。对每份被测文档的每个已设置的值，恰好发生以下情况之一：*保持*、*丢失*（读回时为未设置）、*改变*（读回时为另一个值），或*不可读*（解析器拒绝整份文档）。

首先要确定“未设置”的含义，因为各种形式并不相同。

| DSL 文本中 | 语法树和表单中 | 在 Builder 中保存之后 |
| --- | --- | --- |
| 没有该选项 | 未设置 | 仍然没有 |
| `reasoning = false` | false，与未设置不同 | 保持 |
| `weight = 0`、`rung = 0`、空字符串 | 在 Go 中与未设置无法区分 | 选项从文本中消失；语法树相等 |
| null | DSL 中无法书写；JSON 会省略这类字段 | |
| 默认值 | 把缺少的 `use_reasoning` 变成 false 的是加载器，而不是 DSL | 没有该选项 |
| 未知选项，或 `rung = 1.0` | 解析器忽略它，不给出诊断 | 选项从文本中消失 |
| 语法错误 | 文档被拒绝 | |

第三行和最后两行是现有设计的限制。我们单独统计它们，从不算作保持。本研究围绕八个问题展开。

| | 问题 | 实验之前的预期 |
| --- | --- | --- |
| RQ1 | 哪些转换会丢失信息？ | 每个案例对应一个步骤 |
| RQ2 | 一次无关的可视化编辑能否在没有报错的情况下改变配置？ | 修复前能，修复后不能 |
| RQ3 | 预览与保存的文本有多常不一致？ | 在 D 之前，大多数填有设置的路由都不一致 |
| RQ4 | 跟踪字符串和注释能否找到代码块的正确结尾？ | 能，对 Go 词法分析器接受的所有文本都成立 |
| RQ5 | 一个共享的序列化函数能否消除不一致？ | 能，对它所认识的设置成立 |
| RQ6 | 四个修复能否协同工作而不引入回归？ | 能 |
| RQ7 | 还有什么会失败？ | 不受支持的设置，以及模型引用之外的结构 |
| RQ8 | 这些修复的代价是什么？ | 运行时间没有明显变化；需要修改的位置更少 |

实验计划及其判定标准在第二项实验之前就已冻结（[experiments/plan.md](../experiments/plan.md)）。本仓库从发布版本开始，因此它的历史无法证明这一日期。之后的每处改动都列在 [evidence/changes-after-freeze.md](../evidence/changes-after-freeze.md) 中。

## 4. 现有架构

![模型引用经过的路径，以及每个案例造成损害的位置](../figures/fig01_architecture.png)

*图 1. 报告这些缺陷时，模型引用在系统中经过的路径。字母标出四个案例所涉及的步骤。*

**Go 一侧。** `Decompile` 把已加载的配置写成 DSL 文本。解析器构建语法树，`Compile` 把语法树变成配置，再由一次合并把结果放回基础配置。语法树也会导出为 JSON。Dashboard 运行同样的 Go 代码，只是编译成了 WebAssembly。

**Dashboard 一侧。** Builder 把 JSON 语法树读入表单（`astModelToInput`）。保存时并不打印整份文档，而是用正则表达式匹配块头，再扫描右花括号，由此在文本中找到路由的代码块，然后根据表单写出新的内容，并保留旧代码块中表单不认识的设置（`keepRouteSettingsOutsideForm`）。用户输入时，另一个函数打印预览（`routeDslPreview`）。

这一设计有三个特点与下文有关。同一份模型设置清单在许多地方手工重复：Go 类型、TypeScript 类型、到表单的复制，以及两个打印函数。`MODEL` 语句被视为表单已知的内容，因此会整体替换，表单缺少什么，什么就消失。而文本查找用另一种语言重复了词法分析器的一部分。

## 5. 缺陷的发现与历史重建

![四个案例的时间线](../figures/fig02_timeline.png)

*图 2. issue、拉取请求、评审和合并，时间为 UTC。每一行是一个案例，而不是同一序列中的一步。来源：[evidence/timeline.csv](../evidence/timeline.csv)。*

| 案例 | 发现者 | 根本原因 | 为何没有被注意到 |
| --- | --- | --- | --- |
| A | Zi-Yi-Ming，通过比较往返转换前后的配置 | Go 的语法树、解析器、编译器和反编译器都缺少该设置 | 解析器忽略未知选项，往返转换也不报告任何内容 |
| B | 作者，沿着 A 的设置一路查到 Dashboard | TypeScript 类型、到表单的复制和打印函数都缺少该设置，而保存会替换整条语句 | 保存的文本是合法的 |
| C | 作者，在用含花括号的描述测试 B 时发现 | 三处扫描把每个花括号都计入，包括字符串和注释中的 | 同一字符串中成对的花括号会相互抵消 |
| D | guan404ming，在评审 B 时发现 | 预览有自己的一份更短的设置清单，并且不写 `reasoning = false`；保存则在写 `mode` 时没有转义 | 从来没有人比较过预览和保存的结果 |

### 5.1 四个缺陷，而不是一条链

![各个修复之间的关系](../figures/fig03_relations.png)

*图 3. 案例之间的关系。只有黑色箭头表示技术依赖。*

人们很容易把这件事讲成一个故事：每个缺陷引出下一个。证据并不支持这种说法。我们区分六种关系。

- **直接原因。** 每个案例都有自己的直接原因，见上表。四个原因中没有一个导致另一个。
- **独立的缺陷。** 无论有没有 A，B 都会丢失 `rung`，因为 Go 一侧一直保留它。C 会损坏从未提到模型设置的文档。D 错误显示了 `mode` 和 `lora`，而 A 和 B 都不涉及它们。
- **被另一个缺陷掩盖。** 只要 Go 解析器先丢掉 `reasoning_description`，Builder 对它的丢失就看不出来。A 使 B 的后一半变得可以观察，但并没有造成它。
- **在其他工作中发现。** C 是在测试 B 时发现的，D 是在评审 B 时发现的。这说明它们如何被发现，而不是它们为何存在。
- **共同的弱点。** 在 A、B 和 D 中，同一份清单在多处手工维护。在 C 中，词法分析器的规则用第二种语言重复了一遍。弱点是相同的：同一份知识存在两份。
- **依赖与文本冲突。** B 的 `reasoning_description` 部分需要 A。D 用 wilsonwu 的拉取请求 [#9250](https://github.com/vllm-project/semantic-router/pull/9250) 中的函数打印权重。B 还两次与同一几行上的其他改动冲突，一次是 #9250，一次是 D。这些冲突与因果无关。

我们最初记录的是 B 与 C 之间有冲突。重新执行合并后发现这是错误的。C 的补丁可以干净地应用到 B 的第一个版本；冲突来自 #9250，它在差不多同一时间合并到了同一个文件。

### 5.2 更早的贡献

DsThakurRawat 最先为 A（[#8979](https://github.com/vllm-project/semantic-router/pull/8979)）和 B 的 `rung` 部分（[#9015](https://github.com/vllm-project/semantic-router/pull/9015)）提交了拉取请求，独立复现了 `rung` 的丢失，并为了更完整的修复关闭了这两个请求。#8979 没有覆盖候选迭代。Zi-Yi-Ming 报告了 A，受理了 B 和 C，并建议把共享序列化函数与 B 分开处理。guan404ming 提出了引出 D 的意见，并建议使用共享函数。Bevisy 根据源代码确认了 D。[references/upstream.md](../references/upstream.md) 为每一项都给出了链接。

## 6. 形式化模型与数学分析

![各种转换](../figures/fig04_pipeline.png)

*图 4. 一次编辑依次经过的转换。保存既接收表单，也接收旧文本。*

### 6.1 定义

设 *C* 为已加载配置的集合，*T* 为 DSL 文本的集合，*A* 为语法树的集合，*J* 为 JSON 文档的集合，*F* 为表单状态的集合。各个转换为

```math
\begin{aligned}
\mathrm{Dec}&: C \to T, & \mathrm{Par}&: T \to A \cup \{\bot\}, & \mathrm{Jsn}&: A \to J, & \mathrm{Opn}&: J \to F,\\
\mathrm{Sav}&: T \times F \to T, & \mathrm{Prv}&: F \to T, & \mathrm{Com}&: A \times C \to C .
\end{aligned}
```

⊥ 表示被拒绝的文本，Com 包含与基础配置的合并。投影 *π* 把配置、语法树或表单映射为带有九项设置的模型引用列表。编辑是作用于表单的函数 *e*。当 *π*(*e*(*f*)) = *π*(*f*) 时，称这次编辑是*无关的*。我们希望满足四个性质：

```math
\begin{aligned}
\text{round trip:}\quad & \pi(\mathrm{Com}(\mathrm{Par}(\mathrm{Dec}(c)), c)) = \pi(c)\\
\text{unrelated edit:}\quad & \pi(\mathrm{Par}(\mathrm{Sav}(t, e(f)))) = \pi(\mathrm{Par}(t)), \quad f = \mathrm{Opn}(\mathrm{Jsn}(\mathrm{Par}(t)))\\
\text{preview:}\quad & \pi(\mathrm{Par}(\mathrm{Prv}(f))) = \pi(\mathrm{Par}(\mathrm{Sav}(t, f)))\\
\text{stability:}\quad & R(R(c)) = R(c), \quad R(c) = \mathrm{Com}(\mathrm{Par}(\mathrm{Dec}(c)), c)
\end{aligned}
```

四行依次为往返、无关编辑、预览和稳定性。

### 6.2 比率

*N*<sub>expected</sub> 是所有被测文档（包括被拒绝的文档）中已设置的值的总数。*N*<sub>tested</sub> 是文档数，*N*<sub>comparable</sub> 是预览和保存都能解析的路由数。

```math
L = \frac{N_{\mathrm{lost}}}{N_{\mathrm{expected}}},\quad
A = \frac{N_{\mathrm{altered}}}{N_{\mathrm{expected}}},\quad
P = \frac{N_{\mathrm{rejected}}}{N_{\mathrm{tested}}},\quad
D = \frac{N_{\mathrm{divergent}}}{N_{\mathrm{comparable}}},\quad
R = \frac{N_{\mathrm{newly\ failing}}}{N_{\mathrm{passing\ before}}}
```

*L* 和 *A* 不包括不可读的值，这些值另行列出。因此，较低的 *L* 可能掩盖较高的 *P*，第 11.2 节就有这样的例子。

### 6.3 后面的步骤无法修复什么

**命题 1。** 设 *h* 是集合 *X* 上的函数，*x* 和 *y* 是两个元素，满足 *h*(*x*) = *h*(*y*) 且 *π*(*x*) ≠ *π*(*y*)。那么不存在函数 *g*，使得 *π*(*g*(*h*(*z*))) = *π*(*z*) 对 *X* 中所有 *z* 都成立。

*证明。* 假如存在这样的 *g*，则 *π*(*x*) = *π*(*g*(*h*(*x*))) = *π*(*g*(*h*(*y*))) = *π*(*y*)，矛盾。

把它用于 B，取 *h* = Opn。修复之前，两条只有 `rung` 不同的语句会得到相同的表单。新的 `MODEL` 语句只根据表单计算，所以无论怎样修改打印函数都无法恢复 `rung`，到表单的复制也必须修改。该命题假设 *g* 只能看到 *h*(*z*)。保存还会接收旧文本，因此原则上还有另一种修复方法：从旧文本中取回缺少的设置。Builder 对表单之外的设置就是这样做的。但对于用户可以重新排序的模型列表，这需要一条规则来说明哪个旧模型对应哪个新模型。

**命题 2。** 设 *s* 是从一个模型条目到文本的确定性函数，并设预览和保存都把列表 *m* 打印为 `MODEL` 后接 *s*(*m*<sub>1</sub>), …, *s*(*m*<sub>n</sub>)，且分隔符相同。如果没有条目的名称为空白，那么两条语句相等。

*证明。* 两者是同一个列表的同一个函数。

关于空白名称的条件是必要的，因为预览会略去这样的条目，而保存不会。该命题**没有**说这条语句是正确的。如果 *s* 遗漏某项设置，两者都会遗漏。D 之后、B 之前的版本 `30a3b21f6` 就是一个例子（第 11.3 节）。所以预览性质与无关编辑性质相互独立，各自需要单独的测试。

**重复的往返转换。** 如果 *R* 去掉一组固定的设置并保留其余设置，那么 *R*(*R*(*c*)) = *R*(*c*)。损失在第一次往返后就已全部发生，不会继续增加。这是对代码的一个预测，由第 11.5 节检验。

## 7. 修复方案

**A，#9011。** 在 Go 语法树、它的 JSON 形式、解析器、编译器和反编译器中加入该设置，模型引用和候选迭代都包括在内。当迭代列出的模型与路由相同时，`Decompile` 会省略 `MODEL` 语句。修复之后，只有描述也相同时才会省略。

**B，#9178。** 在三个位置加入两项设置：类型声明、`astModelToInput` 和打印函数。共 {{sz.B.added}} 行生产代码。第一个版本只在保存中打印它们。D 合并之后，这两条打印语句移入共享函数，预览也随之得到了这两项设置。

![扫描器](../figures/fig05_scanner.png)

*图 5. 修复后扫描的各个状态。*

**C，#9246。** 用一个函数 `findBlockClose` 取代三份花括号计数代码，它会跳过字符串（包括其中的转义）和行注释。它是只回答一个问题的扫描器：代码块在哪里结束。它不是解析器：不查找块头，不检查语法，也不会发现种类错误的括号。

**D，#10250。** 把打印单个模型的代码移入 `serializeModelRef`，保存和预览都调用它，并像其他字符串一样对 `mode` 进行转义。

![D 之前与之后](../figures/fig06_corrected.png)

*图 6. 用一个打印函数取代两个。设置清单在类型和到表单的复制中仍然存在。*

| 修复 | 生产文件 | 新增行数 | 删除行数 |
| --- | ---: | ---: | ---: |
| A | {{sz.A.files}} | {{sz.A.added}} | {{sz.A.removed}} |
| B | {{sz.B.files}} | {{sz.B.added}} | {{sz.B.removed}} |
| C | {{sz.C.files}} | {{sz.C.added}} | {{sz.C.removed}} |
| D | {{sz.D.files}} | {{sz.D.added}} | {{sz.D.removed}} |

## 8. 实验设置

**被测代码。** 我们不加修改地运行上游自己的代码。对每个版本，把它的 Go 包 `pkg/dsl` 与一个读取请求并写出回答的小程序一起编译，并把它的 Dashboard 模块打包给 Node 使用。被测函数就是应用程序调用的函数。合并后的状态是上游 `main` 的 `2637c030b`。“全部修复”指这一状态加上 #9178 的 `9f4cf1b89`。

**两种比较。** 修复前后的版本反映用户当时实际使用的代码，但其中也包含上游的其他改动。只有第 12 节的消融实验在同一基础上增减四个补丁，才能单独考察一个修复。

**判定依据。** 生成器先把文档构造成数据结构，再用自己的打印函数输出，并记录每个值和每个代码块的边界。预期结果来自这里，而不是来自被测代码。在 EXP-11 中，Go 解析器对全部 {{pb.readable}} 份可读文档的解读与生成器的意图完全一致（{{pb.misread}} 处差异），并拒绝了全部 {{pb.invalid}} 份无效文档。

| | 实验 | 结果 |
| --- | --- | --- |
| EXP-01 | 已公开的复现步骤；在旧源代码上运行每个修复的测试 | PASSED |
| EXP-02 | Go 中模型引用的 YAML 往返转换 | PASSED |
| EXP-03 | 七类无关编辑 | PASSED |
| EXP-04 | 设置的组合，预览与保存的对比 | PASSED |
| EXP-05 | 字符串与转义 | PASSED |
| EXP-06 | 代码块边界 | PASSED，有 {{bl.after.C.headerNotFound}} 个块头未找到 |
| EXP-07 | 数字 | PASSED |
| EXP-08 | 整条路由的预览与保存对比 | 模型部分 PASSED，条件部分 FAILED |
| EXP-09 | 1 到 100 次往返转换 | PASSED |
| EXP-10 | Go 与 TypeScript 对比 | PASSED |
| EXP-11 | {{pb.documents}} 份生成的文档 | **FAILED**，涉及 {{pb.after.valid.share}} 的有效文档和 {{pb.after.boundary.share}} 的边界文档 |
| EXP-12 | 上游仓库各配置中的模型引用 | PASSED |
| EXP-13 | 浏览器中的真实 Builder | PASSED |
| EXP-14 | 消融 | PASSED |
| EXP-15 | 变异测试 | PASSED |
| EXP-16 | 运行时间与内存 | PASSED |
| EXP-17 | 回归检查 | PASSED |
| EXP-18 | 仍然存在的缺陷 | {{rs.candidates}} 个中有 {{rs.left}} 个可复现 |

PASSED 表示结果达到计划中的标准。FAILED 表示没有达到，第 15 节解释原因。

**环境。** 一台笔记本电脑，Intel Core i9-9880H，16 个线程，16 GB 内存，macOS 14.2.1，Go 1.25.14，Node 25.9.0，Python 3.12.9。所有工具的版本见附录 D。

**统计。** 网格对其列出的取值是完整的，因此结果是计数，不给区间，也不做检验。随机语料是从我们的生成器中抽取的样本，其比率附有 95% Wilson 区间 [25]，该区间描述的是生成器，而不是真实用户的配置。同一份文档运行两次只计一次。

## 9. 数据集说明

| 总体 | 规模 | 类型 | 用于 |
| --- | ---: | --- | --- |
| 历史矩阵，七项设置，**不**包括 `rung` 和 `reasoning_description` | {{pv.matrix.n}} | 完整网格 | EXP-04 |
| 含这两项设置的历史兼容性用例 | {{pv.compatibility.n}} | 完整网格 | EXP-04 |
| 新网格，全部九项设置 | {{pv.grid.n}} | 完整网格 | EXP-04 |
| 历史字符串 | {{st.historical.n}} | 列表 | EXP-05 |
| 随机字符串 | {{st.random.n}} | 样本 | EXP-05 |
| YAML 决策，模型引用与候选迭代 | {{be.cases}} + {{be.iterCases}} | 完整网格 | EXP-02 |
| EXP-11 的文档：有效、边界、无效 | {{pb.valid}} + {{pb.boundary}} + {{pb.invalid}} | 样本，{{pb.seeds}} 个种子 | EXP-11 |
| 消融实验的配置 | {{ab.n}} | 样本 | EXP-14 |
| 上游仓库中互不相同的配置 | {{rw.unique}} | 普查 | EXP-12 |

历史总体产生于 #10250 和 #9178 的工作中，我们按照其说明重新构造。它们与新网格有重叠，因此我们从不把它们相加。生成的文档包含配方（recipe）、信号、路由、注释、多行字符串、转义、Unicode 和全部九项设置，比真实文件密集得多。

**纳入范围。** 本报告研究模型引用的九项设置以及它们周围的路由文本。涉及模型引用、路由代码块的查找，或路由的名称、描述、优先级或条件的实验和候选缺陷，属于这一范围。在此范围内，我们报告所发现的每一种失败。其他设置不在范围之内。EXP-03、EXP-08 和 EXP-11 在语法树中比较它们，作为 Builder 编辑的对照；除此之外，本报告不对它们作任何论断。这不是该项目全部缺陷的完整清单。

**真实配置。** 我们取上游 `main` 中全部 {{rw.yaml}} 个含有决策的 YAML 文件和全部 {{rw.dsl}} 个 DSL 文件。加载器拒绝单独加载其中 {{rw.notLoaded}} 个 YAML 文件，多数是因为它们是片段、模板，或用于测试无效文件的输入。去重之后剩下 {{rw.unique}} 份，共有 {{rw.decisions}} 个决策和 {{rw.references}} 个模型引用。

*表 1. 项目自己的配置使用每项设置的频率，按模型引用计。*

| 设置 | 引用数 | 占比 |
| --- | ---: | ---: |
{{rows:distribution}}

B 所丢失的两项设置是最少见的两项。这些文件是示例、测试和部署模板。我们没有私有部署的数据。

## 10. 评价指标

第 6.2 节定义了各个比率。另外使用四个术语。

- 如果一份文档的每个已设置的值都得到保持，也没有多出任何值，则称它*完好*。
- 如果文本能够解析而模型引用不同，则称改变是*静默的*。被拒绝的文本单独统计，因为用户会看到错误。
- 如果保存的文本不包含某次编辑，则称这次编辑*被丢弃*。
- 如果一个测试在变异体上失败而在未修改的代码上通过，则称它*发现*了该变异体。

当 Go 语法树中的值相同时，两个值就相等，因此写法无关紧要。数字按双精度浮点数比较。

## 11. 主要结果

### 11.1 复现与后端往返转换（RQ1）

在旧代码上，已公开的复现步骤共运行 {{rep.before.n}} 次，都出现了所报告的故障；在修复后的代码上运行 {{rep.after.n}} 次，全部正确。每个修复自带的测试在修复前的源代码上都会失败：

*表 2. 每个拉取请求所修改的测试文件中的测试，分别在修复前后的源代码上运行。*

| 案例 | 修复 | 之前 | 之后 | 测试数 | 之前失败 | 之后失败 |
| --- | --- | --- | --- | ---: | ---: | ---: |
{{rows:own}}

在 {{be.cases}} 个决策的 YAML 往返转换中，没有 A 的代码丢失了 {{be.refs.without.expected}} 个已设置的值中的 {{be.refs.without.lost}} 个。它们正是全部 {{be.refs.without.rd}} 条描述，除此之外没有别的。在候选迭代中，{{be.iter.without.expected}} 个值丢失了 {{be.iter.without.lost}} 个，同样恰好是全部描述。有了 A，没有值丢失、改变或多出。原本省略的描述仍然省略。

![各步骤中每项设置的丢失比例](../figures/fig07_losses.png)

*图 7. 在可以读取的文本中，已设置的值丢失的比例。数据：EXP-02、EXP-04。*

每个步骤丢失的恰好是它那份手写清单所缺少的设置。预览丢失了一半的 `reasoning` 值，即所有明确写出的 false。这支持 RQ1 的假设。

### 11.2 无关编辑（RQ2）

我们在 {{ed.docs}} 份文档中各打开一条路由，提高其优先级，然后保存。

*表 3. 优先级编辑的结果。前三列计数为文档数，后四列为已设置的值的数量。*

| 状态 | 版本 | 无法解析 | 静默改变 | 完好 | 丢失 | 改变 | 不可读 | 全部值 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:edits}}

![优先级编辑的结果](../figures/fig08_edits.png)

*图 8. 同样的计数，以文档计。A 在这里没有作用，因为这些文档一开始就是 DSL 文本，而它加入的设置会在表单中丢失。*

修复之前，大多数编辑会破坏文档，用户能看到错误。C 消除了几乎所有这类错误，而**静默**改变的数量从 {{ed.before.C.silent}} 上升到 {{ed.before.D.silent}}。这些丢失不是 C 造成的，而是此前被错误掩盖了。只有 B 能消除它们。应用全部修复之后，七类共 {{ed.after.runs}} 次编辑中，没有一次产生不可读的文本或改变模型引用。在 {{ed.docs}} 份文档中，有 {{ed.after.notApplied}} 份的优先级编辑根本没有生效，原因见第 15 节。

### 11.3 预览与保存的文本（RQ3、RQ5）

*表 4. 预览与保存的对比。“文本相同”比较 MODEL 语句，“引用相同”比较 Go 解析器从中读出的内容。*

| 总体 | 状态 | 用例 | 文本相同 | 两者可读 | 引用相同 | 预览被拒 | 保存被拒 | 预览丢失的值 | 保存丢失的值 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:preview}}

![预览与保存的对比](../figures/fig09_preview.png)

*图 9. 预览与保存的一致程度。数据：EXP-04、EXP-08。*

在 D 之前，{{pv.matrix.n}} 个历史用例中有 {{pv.before.D.matrix.sameText}} 个的预览与保存文本相同，与 #10250 所述一致。在新网格中，不一致率为 *D* = {{pv.differ}} / {{pv.before.D.grid.comparableAST}} = {{pv.differ.share}}。在 {{rt.routes}} 条随机路由上，可比较的 {{rt.before.D.comparable}} 条中有 {{rt.before.D.models}} 条不一致，即 {{rt.differ.share}}（区间 {{rt.differ.ci}}）。D 之后，所有总体中的不一致率都为零。

标为“D 之后”的行说明了为什么一致还不够。在全部 {{pv.before.B.grid.sameAST}} 个用例中，预览与保存都一致，而两者都丢失了 {{pv.lostAfterD}} 个值，全部是 `reasoning_description` 或 `rung`。B 之后没有任何丢失。

历史矩阵不改变这两项设置。它在 B 之后仍然通过，说明 B 没有影响另外七项。但它不能作为这两项新设置的证据，这方面的证据来自兼容性用例和新网格。

### 11.4 查找代码块的结尾（RQ4）

*表 5. `findBlock` 在 {{bl.documents}} 份有效文档中为 {{bl.blocks}} 个代码块找到的结尾。*

| 状态 | 代码块 | 正确 | 太短 | 太长 | 未找到结尾 | 未找到块头 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:blocks}}

生成器与 Go 词法分析器在全部 {{bl.goAgreesWithGenerator}} 份文档上一致。有 {{bl.blocksWithSpecialBraces}} 个代码块的字符串或注释中含有花括号，其余 {{bl.before.C.plainBlocks}} 个的结尾从未出错，但有 {{bl.before.C.plainNotFound}} 个没有找到块头。C 之后，凡是找到块头的代码块，结尾都正确。在 {{xl.soup}} 个随机词元序列中，Go 词法分析器接受 {{xl.soup.accepted}} 个，TypeScript 扫描与它每次都一致。因此，RQ4 对代码块的结尾成立，但对开头不成立：C 没有改变查找块头的方式。

在 {{ml.documents}} 份格式错误的文档中，Go 拒绝了 {{ml.rejected}} 份。旧扫描给出了 {{ml.before.spanGiven}} 个结尾，其中 {{ml.before.spanStillRight}} 个正确。新扫描给出 {{ml.after.spanGiven}} 个，全部正确，并拒绝了其余 {{ml.after.refused}} 个。

### 11.5 字符串、数字与重复转换

![字符串](../figures/fig10_strings.png)

*图 10. 写入 `mode` 再读回的字符串。数据：EXP-05。*

*表 6. 读回后不变、被拒绝或变成另一个字符串的数量。*

| 取值 | 写入位置 | 被测数量 | 相同 | 被拒绝 | 另一字符串 |
| --- | --- | ---: | ---: | ---: | ---: |
{{rows:strings}}

三个历史计数，即 {{st.historical.before.rejected}} 个被拒绝、{{st.historical.before.different}} 个不同、修复后 {{st.historical.after.same}} 个正确，与 #10250 所述完全一致。预览会略去模型名称为空白的行，因此历史取值中的 {{st.historical.blank}} 个和随机取值中的 {{st.random.blank}} 个不会出现在预览中。

权重另有一处故障。JavaScript 用指数形式打印很小和很大的数，而 DSL 没有这种写法。在 {{wt.random}} 个随机权重中，#9250 之前的保存有 {{wt.save9250.random.rejected}} 个无法读回，D 之前的预览也有同样的 {{wt.previewD.random.rejected}} 个。此后每个权重都精确无误。

![重复的往返转换](../figures/fig11_drift.png)

*图 11. 经过最多 100 次往返转换后保留的值。各条线都是水平的。数据：EXP-09。*

*表 7. 每种情况在 200 个用例上的重复往返转换。在 1、2、5、10、25、50 和 100 次时，各项计数都相同。*

| 循环 | 状态 | 值 | 丢失，1 次 | 丢失，100 次 | 不可读，1 次 | 不可读，100 次 | 完好，1 次 | 完好，100 次 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:repeat}}

所有损害都在第一次转换中发生，与第 6.3 节的预测一致。两种语言各自打印了 {{xl.references}} 个随机模型引用，Go 从两边读回的 {{xl.equal}} 个全部相等，其中 {{xl.spelling}} 个写法也相同。

### 11.6 生成的文档（RQ2、RQ7）

EXP-11 在 {{pb.documents}} 份文档中各编辑一条路由，并检查五个性质：编辑生效、文本可以解析、模型引用保持、其他内容保持，以及预览与保存给出相同的引用。

*表 8. 至少违反一个性质的文档，按种子列出。*

| 种子 | 有效 | 之前失败 | 之后失败 | 边界 | 之前失败 | 之后失败 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:seeds}}

有效文档的失败率从 {{pb.before.valid.share}}（{{pb.before.valid.ci}}）降到 {{pb.after.valid.share}}（{{pb.after.valid.ci}}）。每份边界文档都特意含有一个不寻常的特征，其失败率从 {{pb.before.boundary.share}} 降到 {{pb.after.boundary.share}}（{{pb.after.boundary.ci}}）。**“不再有失败”的假设被否定。** 剩下的每个失败都有可以从输入中看出的原因：

*表 9. 应用全部四个修复后的失败，按解释它们的文档特征列出。*

| 特征 | 发生的情况 | 文档 |
| --- | --- | ---: |
{{rows:causes}}

在 {{pb.after.references}} 份文档中，模型引用在没有报错的情况下改变：同一配方中*另一条*路由的多行描述含有 Windows 换行符，保存后变成了 Unix 换行符。对 RQ2 来说，这意味着修复之后严格的答案仍然是“能”，至少在这种罕见的情况下如此。

### 11.7 项目自己的配置（RQ7）

没有 A 时，{{rw.unique}} 份配置的往返转换丢失了 {{rw.without.expected}} 个值中的 {{rw.without.lost}} 个，即仅有的三条描述，都在同一个文件中。有了 A 就没有丢失。{{rw.with.intact}} 份配置完好。另外两份是没有 `modelRefs` 的测试文件，它们从候选迭代中得到一个模型。项目文档说明了这一行为。

接着，我们在 {{rw.sources}} 份文本中提高每条路由的优先级，共 {{rw.edits}} 次编辑。在 B 之前，{{rw.b.beforeB.documentsWithFailure}} 份文本中的 {{rw.b.beforeB.failedEdits}} 次编辑丢失了 {{rw.b.beforeB.expected}} 个值中的 {{rw.b.beforeB.lost}} 个。这里包括文档中的所有值，每次编辑都重新计数。B 之后没有丢失。在 {{rw.edits}} 次编辑中，D 之前预览有 {{rw.b.beforeAll.previewDiffers}} 次与保存不同，之后为 {{rw.b.afterB.previewDiffers}} 次。这些文件中没有任何花括号会干扰旧扫描。C 对用户自己编写的文本有意义，对这些示例则没有影响。

### 11.8 浏览器与回归（RQ6）

*表 10. Builder 浏览器测试通过的次数，使用 Chromium、真实的 Builder 和真实的 Go 编译器。*

| 代码树 | C 的测试 | D 的测试 | B 的测试 |
| --- | ---: | ---: | ---: |
{{rows:browser}}

每个测试在缺少对应修复时都会失败，并出现所报告的症状；有了修复就会通过。应用全部修复后的 {{br.int.runs}} 次运行全部通过。第一轮是在繁忙的机器上进行的，20 次运行中有三次达到 30 秒的时限，当时开发服务器正在编译首个页面。我们重新运行了这两种配置，表中是第二轮的结果。这些测试中只有 Dashboard 的登录、设置和无关的 API 调用由固定的回答代替。

*表 11. 有无 B 时对整个项目的检查。*

| 检查 | `main` | `main` 加 B |
| --- | --- | --- |
{{rows:regression}}

有一个 Go 测试被跳过，因为它需要这台机器上没有的 Helm。在第一次并行运行中，`main` 上有 {{rg.main.unit.firstFailed}} 个单元测试超时，加上 B 后有 {{rg.int.unit.firstFailed}} 个。单独运行时全部通过。Prettier 想要修改的 {{rg.main.format}} 个文件和超出的体积预算在 `main` 上同样存在。回归率为 *R* = 0。B 增加了 {{rg.new}} 个测试。Go 测试在 `main` 上和加上 B 后结果相同，B 没有修改任何 Go 文件。使用项目配置的 `golangci-lint` 2.13.2 在 `main` 的 `pkg/dsl` 和 `pkg/config` 中没有报告任何问题。

| | 结论 |
| --- | --- |
| RQ1 | 得到支持。每个步骤丢失的恰好是它自己的清单所缺少的设置。 |
| RQ2 | 修复之前能。修复之后，EXP-03 的 {{ed.after.runs}} 次编辑支持该假设，而 EXP-11 中 {{pb.after.references}} 份含 Windows 换行符的文档**否定**了它。 |
| RQ3 | 在 D 之前，网格用例中占 {{pv.differ.share}}，随机路由中占 {{rt.differ.share}}。 |
| RQ4 | 对代码块的结尾得到支持。块头是另一个问题。 |
| RQ5 | 对模型引用得到支持。{{rt.routes}} 条路由中仍有 {{rt.after.B.when}} 条的条件不同。 |
| RQ6 | 得到支持。 |
| RQ7 | {{rs.left}} 个缺陷或限制，见第 15 节。 |
| RQ8 | 见第 14 节。 |

## 12. 消融研究

### 12.1 十六种组合

{{ab.n}} 份随机配置各自走完全程：反编译、在 Builder 中打开、提高优先级、保存、编译、合并。所有变体使用同一基础，因此只有所列的修复不同。

*表 12. 按所应用的修复列出的结果。最后三列分别统计值、值和配置。*

| 修复 | 完好 | 静默改变 | 被拒绝 | 编辑被丢弃 | 丢失的值 | 不可读的值 | 预览不同 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
{{rows:ablation}}

![消融](../figures/fig12_ablation.png)

*图 12. 按所应用的修复列出的完好配置数。*

- **A、B 和 C 缺一不可。** 只有同时包含这三者的组合才能让每份配置都完好。
- **A 和 B 相互需要。** 单独应用 A 时有 {{ab.A.intact}} 份配置完好，单独应用 B 时有 {{ab.B.intact}} 份，两者同时应用时有 {{ab.AB.intact}} 份。
- **有 A 而没有 C 时，不可读的文本更多**，为 {{ab.A.rejected}} 份，而不是 {{ab.none.rejected}} 份。A 保留下来的描述可能含有花括号，它们会进入旧扫描。
- **D 在这里没有改变任何保存的文本。** 它只影响预览：没有它时，{{ab.n}} 份中有 {{ab.none.previewDiffers}} 份不同；有了它就没有差异。未转义的 `mode` 在这里没有显现，因为加载器只接受它的两个取值。

### 12.2 人为故障

我们在修复后的代码中逐一放入 {{mu.n}} 个故障，每次都运行项目的测试和我们的性质检查。

*表 13. 人为故障、因此失败的项目测试数，以及我们的性质是否发现。*

| 故障 | 位置 | 失败的测试 | 被我们的性质发现 |
| --- | --- | ---: | --- |
{{rows:mutants}}

![变异体](../figures/fig13_mutants.png)

*图 13. 哪些故障被发现，以及由什么发现。*

在 {{mu.n}} 个故障中，项目的测试发现了 {{mu.unit}} 个，我们的性质发现了 {{mu.prop}} 个。没有故障只被我们的性质发现。有三个需要说明。

- “把值为零的 `rung` 当作未设置” 没有被我们的性质发现，因为按我们的定义，零不是已设置的值。
- “描述不同时仍省略 `MODEL`” 没有被我们的网格发现，因为网格中没有路由与迭代描述不同的决策。项目自己的测试覆盖了它。
- “扫描从块头而不是从花括号开始” 没有被任何一方发现。这在我们预料之中。修复后的扫描会跳过字符串，因此结果相同，这个故障没有改变任何东西。

## 13. 稳健性与敏感性分析

**种子。** 表 8 分别列出五个种子。修复后的失败率彼此接近，因此结果不依赖某一个种子。

**密度。** 我们的文档以二分之一的概率设置每个选项。在真实文件中，设置 `reasoning_description` 的引用占 {{rw.share.reasoningDescription}}，设置 `rung` 的占 {{rw.share.rung}}（表 1）。不能把生成文档的比率理解为用户遇到的比率。真实文件更能反映频率：{{rw.sources}} 份文本中有 {{rw.b.beforeB.documentsWithFailure}} 份受到 B 的影响。

**不同的编辑。** EXP-03 的七类编辑对模型引用造成的损害相同。关键在于路由被保存，而不在于改了什么。

**写法。** 字符串的十八种写法，包括八进制和 Unicode 转义以及换行，在保存后都保持其值（{{st.literals}} 种中的 {{st.literals.kept}} 种）。

**历史数字。** 我们重新计算了 #10250 和 #9178 公布的数字。

| 已公布 | 本文重新计算 | 是否相同 |
| --- | --- | --- |
| #10250：修复前 30 个单元测试中有 14 个失败 | {{own.D.total}} 个中的 {{own.D.before.failed}} 个 | 是 |
| #10250：修复前两个浏览器测试都失败 | 这两个测试的 4 次运行中通过 0 次 | 是 |
| #10250：浏览器测试 20 次运行通过 20 次 | 在含 B 的代码树上，20 次中通过 20 次 | 是，使用的是较晚的代码树 |
| #10250：3,240 个中修复前 54 个相同，修复后全部相同 | {{pv.matrix.n}} 个中的 {{pv.before.D.matrix.sameText}} 个和 {{pv.before.B.matrix.sameText}} 个 | 是 |
| #10250：5,451 个字符串中修复前 2,231 个被拒绝、747 个不同，修复后没有 | {{st.historical.before.rejected}} 个、{{st.historical.before.different}} 个，之后 {{st.historical.after.same}} 个全部相同 | 是 |
| #9178：3,240 个用例仍然一致 | {{pv.after.B.matrix.sameText}} | 是 |
| #9178：另外 243 个用例一致 | {{pv.after.B.compatibility.sameText}} | 是 |
| #9178：十行生产代码 | {{sz.B.added}} | 是 |

## 14. 性能与可扩展性

这台笔记本电脑并不完全空闲。Dashboard 部分开始前的平均负载为 {{pf.load}}，结束后为 {{pf.loadAfter}}。两种状态在每次重复中轮流测量，因此它们的比值比单独的时间更可靠。Go 的内存分配不受负载影响。这些是 2026 年 12 月 28 日的历史测量。运行时间没有为本版本重新测量。

![运行时间](../figures/fig14_performance.png)

*图 14. 每次操作的时间中位数与路由中模型数量的关系，以及第 5 至第 95 百分位数。数据：EXP-16。*

*表 14. Dashboard 函数的毫秒数，{{pf.reps}} 次重复的中位数以及第 5 至第 95 百分位数。*

| 操作 | 模型数 | 没有 B、C、D | 全部修复 | 比值 |
| --- | ---: | ---: | ---: | ---: |
{{rows:time}}

*表 15. `main` 上的 Go 函数。最后两列是每次操作的中位数。*

| 操作 | 模型数 | 毫秒 | 分配的 MB | 分配次数 |
| --- | ---: | ---: | ---: | ---: |
{{rows:gotime}}

![内存](../figures/fig15_memory.png)

*图 15. 一次操作分配的内存。对于 Dashboard，这是堆的增长；如果其间运行了垃圾回收，它就是下界，从 1,000 个模型起便是如此。*

**运行时间。** 时间与模型数量成正比。保存一条有十个模型的路由，没有这三个修复时需要 {{pf.save.10.before}} 毫秒，有修复时需要 {{pf.save.10.after}} 毫秒。修复后的保存还为每个模型多写出两项设置，因此差异中有一部分是以前缺少的文本。对于 100 个模型，预览所需的时间是原来的 {{pf.preview.100.ratio}} 倍，因为它现在像保存一样转义字符串并格式化数字，但仍然只需 {{pf.preview.100.after}} 毫秒。查找代码块的开销是原来的 {{pf.findblock.100.ratio}} 倍，因为扫描现在会识别引号和注释。对于十个模型，每项差异都远小于一毫秒。

**内存。** 保存 10,000 个模型时，堆增长 {{pf.mem.10000.after}} MB，而不是 {{pf.mem.10000.before}} MB，对应的文本为 {{pf.source.10000}} MB。在 Go 中，解析占主要部分：对于同样的文本，它分配 {{pf.go.parse.10000.bytes}} MB，编译几乎没有增加。修复没有改变这一点。我们在 2026 年 12 月 29 日又测量了两次内存（[第一次重复](../results/exp16/memory-repeat/summary.json)、[第二次重复](../results/exp16/memory-repeat-2/summary.json)）。Go 的内存分配相差不到 2%，堆增长相差不到 6%，只有一处例外：在第一次重复中，应用全部修复且模型数为 1,000 和 10,000 时，结果分别为 {{pf.memRepeat.1000.after}} 和 {{pf.memRepeat.10000.after}} MB，而不是 {{pf.mem.1000.after}} 和 {{pf.mem.10000.after}} MB。第二次重复又得到了原来的数值。我们没有查明第一次重复为何不同，因此这些规模下的堆增长只是粗略数值。

**维护。** 在 D 之前，为模型引用增加一项设置需要修改两个输出函数，现在只需修改一个。但仍然必须手工把它加入 Go 语法树、语法树的 JSON 形式、解析器、编译器、两个反编译函数、TypeScript 类型以及到表单的复制代码。遗漏其中任何一处，构建都不会失败。

## 15. 失败案例与仍然存在的缺陷

在我们测试的版本上，以下问题在应用全部四个修复后仍能复现。它们都不属于这四个 issue。清单包含我们在第 9 节所述范围内发现的问题，并不完整。编号与 [EXP-18](../results/exp18/summary.json) 中的相同。

| | 发生的情况 | 位置 |
| --- | --- | --- |
| R1 | 如果候选迭代列出的模型与路由相同，往返转换会用迭代的 `reasoning`、`effort`、`mode` 和 `weight` 取代路由的对应设置，并丢掉 `rung`；阶梯配置因此无法再加载 | Go 反编译器 |
| R2 | 从 2^63 起的整数权重会写成解析器拒绝的形式 | Go 反编译器 |
| R3, R4, R5 | 未知选项、`reasoning_family` 或带小数点的 `rung` 会被忽略而没有提示，保存后就会消失 | Go 解析器 |
| R6 | 如果多行字符串中的某一行看起来像路由的块头，编辑会写入该字符串 | Builder |
| R7 | 对有缩进的顶层路由的编辑会被丢弃 | Builder |
| R8 | 如果配方的块头后面有注释，对其中内容的编辑会被丢弃 | Builder |
| R9 | 如果路由名称使用了 Dashboard 不会写出的转义，对它的编辑会被丢弃 | Builder |
| R10 | 在配方中编辑会把其字符串中的 Windows 换行符变成 Unix 换行符 | Builder |
| R11 | 保存会去掉路由描述首尾的空格 | Builder |
| R12 | 模型列表中的空行会保存为 `MODEL ""`，而预览不显示它 | Builder |
| R13 | 被编辑路由内部的注释会被删除 | Builder |
| R14 | 大于 2^53 的 `rung` 会被舍入 | JSON、JavaScript |
| R16 | 不是合法 UTF-8 的字节会变成替换字符 | JSON |
| R17 | 明确写出的零和空字符串会从文本中消失 | Go 语法树的设计 |
| R18 | 预览会缩短带引号的信号名称中的空白 | 预览 |
| R19 | 对来自 `DECISION_TREE` 的路由的编辑会被丢弃 | Builder |

候选缺陷 {{rs.notReproduced}}（第二条 `MODEL` 语句会丢失）没有复现。

其中 R1 最重要。它与 A 为 `reasoning_description` 填补的缺口相同，但对另外五项设置仍然存在。其中四项会在没有提示的情况下改变已部署的值；缺少 `rung` 时，加载器会拒绝配置。R6 到 R9 解释了 EXP-11 的大多数失败。它们有共同的原因：块头仍然由正则表达式查找。R13 和 R17 可能是设计中可以接受的限制。对 R6 到 R19，我们直接测试了修改文本的函数。之后我们在 Chromium 中重复了 R6 到 R9、R11 到 R13、R18 和 R19，结果相同。对 R7、R8、R9 和 R19，Builder 甚至显示“Saved”。对 R10，粘贴文本时普通编辑器已把 Windows 换行符变成 Unix 换行符，所以这种情况只会出现在纯文本备用编辑器中。

**上游状态。** 我们在 2026 年 12 月 29 日读取了以下状态。

| 报告 | 涉及 | 报告人 | 已接受 | 已分派 | 修复 |
| --- | --- | --- | --- | --- | --- |
| [#10438](https://github.com/vllm-project/semantic-router/issues/10438) | R1 | 作者 | 否 | 否 | 未提交 |
| [#10443](https://github.com/vllm-project/semantic-router/issues/10443) | R7、R8、R9、R19：“Saved”提示 | 作者 | 否 | 否 | 未提交 |
| [#10444](https://github.com/vllm-project/semantic-router/issues/10444) | R6、R7、R8、R9：块头的查找 | 作者 | 否 | 否 | 未提交 |
| [#10445](https://github.com/vllm-project/semantic-router/issues/10445) | R12 | 作者 | 否 | 否 | 未提交 |
| [#9848](https://github.com/vllm-project/semantic-router/issues/9848) | 未知和拼错的选项，如 R3 到 R5 | Bevisy | 是 | 是 | Bevisy 的 [#9856](https://github.com/vllm-project/semantic-router/pull/9856)，2026 年 12 月 29 日**已合并** |

作者的四个 issue 是缺陷报告，不是修复。其中提到了本地的试验性改动；这些改动从未提交，本仓库既不包含也不评估它们。#9856 在我们测试的版本之后才合并，我们没有在它之上运行实验。因此 R3 到 R5 描述的是 `2637c030b`。其余条目没有作为 issue 报告。

**原因。** 我们只从输入判断每个原因，不看结果。这样可以解释 EXP-11 的全部 {{pb.after.failed}} 个失败。在 EXP-06 中，全部 {{cs.headers}} 个未找到的块头，其名称都使用了 Dashboard 不会写出的转义。在 EXP-08 中，B 之后仍有差异的全部 {{cs.conditions}} 条路由，都在带引号的名称中含有会被预览缩短的空白（[results/causes](../results/causes/summary.json)）。这说明失败出现在哪里，但不能证明对代码的某项改动会消除它们。

**哪些做法没有奏效。** 我们自己关于 RQ2 的假设没有成立。生成器的一个早期版本在含 Windows 换行符的文档中破坏了自己的多行字符串，看起来像是路由器的缺陷，直到我们把它与 Go 解析器对比才发现。EXP-02 的第一次运行把无害的写法计为改变。

## 16. 集成与上游贡献历史

![#9178 的演变](../figures/fig16_evolution.png)

*图 16. #9178 的三个状态。*

B 的拉取请求在 C 和 D 合并之前就已提交，因此必须跟随它们调整。它的第一个版本 `b5dfb9682` 获得了四次批准。随后 #9250 修改了打印权重的那一行，紧邻 B 新增的几行。合并提交 `48f97186f` 解决了这一冲突，并纳入了 C；按照项目规则，新的提交会使此前的批准失效。两位评审者再次批准。之后 D 移动了整个打印函数。合并提交 `9f4cf1b89` 把 B 的两条语句放入共享函数，批准再次失效。Zi-Yi-Ming、wilsonwu 和 guan404ming 于 2026 年 12 月 28 日批准了这一版本。

2026 年 12 月 29 日，#9178 仍未合并。没有检查失败，它带有 `pr/blocked` 标签。我们不预测它是否会合并。

一个评审问题影响了最终的形态。共享打印函数本可以成为 #9178 的一部分。Zi-Yi-Ming 建议单独跟踪，于是 D 有了自己的 issue 和拉取请求。这让两项改动都保持较小，代价是多了一次合并。

## 17. 效度威胁

**构念效度。** 我们用九项设置代表“配置语义”。路由器是否因此作出不同的路由决定，没有测试。丢失 `rung` 只影响使用阶梯的路由，丢失描述只在选择器读取它时才有影响。

**内部效度。** 修复、测试和本研究都由作者完成。为降低这一风险，我们采用与修复没有共用代码的判定依据、以旧版本为对照、使用变异体，并公开全部原始结果。对 DSL 的错误理解会同时影响生成器和我们对结果的解读。Go 解析器是对此的检验。

**版本之间的比较**包含上游的其他改动。因此，表 3 把 #9250 单独列为一个状态。只有第 12 节单独考察了各个修复。

**外部效度。** 这是一个项目和一类缺陷。生成的文档比真实文档密集，而真实文件是公开的示例。我们无法说明有多少用户受到影响。

**结论效度。** 某个总体中没有失败，并不能说明该总体之外的输入。区间描述的是生成器。

## 18. 局限

- #9178 尚未合并，其最终形式仍可能改变。
- 所有实验都在一种操作系统上运行。浏览器测试只使用了 Chromium。
- 除 EXP-13 外，Dashboard 的函数在 Node 中运行，而不是在浏览器中。
- `reasoning_family` 不在九项设置之内，因为 Go 解析器不读取它。
- 本报告不对第 9 节所述范围之外的设置作任何结论，可能还存在其他缺陷。
- 文献检索不是系统性的。

## 19. 未来工作

1. 在 `candidateIterationsCoverModelRefs` 中比较全部设置，而不是三项（R1）。
2. 在包含 #9856 的版本上重复 EXP-18；#9856 会报告未知的 `MODEL` 选项（R3 到 R5）。这样的报告本会让 A 立即暴露。
3. 使用 Go 解析器已经写入 JSON 语法树的位置信息来查找代码块，取代正则表达式（R6 到 R9）。
4. 增加一个测试，通过反射填写模型引用的每个字段，并让它走完整条路径。一旦某项设置在一处加入而在另一处遗漏，它就会失败。
5. 从 Go 类型生成 TypeScript 类型和到表单的复制代码。

## 20. 结论

四个缺陷症状相似，原因不同。如果可视化编辑器替换一条它没有完全理解的语句，就会丢失它不理解的内容，而且不作任何提示。在我们测试的所有总体上，四个修复为模型引用的九项设置阻止了这种情况，只有配方中的 Windows 换行符例外。它们能协同工作，项目的测试没有一个因此失败。

有两点经验不限于这个项目。与保存文本一致的预览，可能与错误的文本一致。消除一条错误消息的修复，可能让其下的静默丢失显露出来，因此在可见失败减少的同时，应当关注静默失败的数量。

剩下的工作主要集中在一处：编辑器应当向解析器询问代码块的位置，而不应自己查找。

## 参考文献

{{references}}

## 附录 A. 复现说明

```
npm ci && scripts/verify.sh            # checks every number, table and report against the recorded results
scripts/setup.sh core                  # builds the upstream revisions
experiments/run_all.sh core            # runs EXP-01 to EXP-12, EXP-14, EXP-18 and the causes check
scripts/setup.sh full && experiments/run_all.sh full   # adds the browser, mutation and regression experiments
experiments/exp16.sh memory; experiments/exp16.sh time   # time on a quiet machine
```

[REPRODUCIBILITY.md](../REPRODUCIBILITY.md) 列出了版本、种子、运行时间和磁盘用量。

## 附录 B. 完整的缺陷时间线

[evidence/timeline.csv](../evidence/timeline.csv) 包含 30 个事件及其时间、人员和链接。[references/upstream.md](../references/upstream.md) 按版本列出 #9178 的批准记录。

## 附录 C. 源代码级改动分析

| 修复 | 函数或类型 | 改动 |
| --- | --- | --- |
| A | `ModelRef`、`ModelRefJSON`、`rawToModelRef`、`appendModelRef`、`compileCandidateIteration`、`decisionToRoute`、`configModelRefToDSLModelRef`、`modelRefOptions`、`candidateIterationModelRefOptions` | 传递 `reasoning_description` |
| A | `candidateIterationsCoverModelRefs` | 同时比较描述 |
| B | `RouteModelInput`、`ASTModelRef` | 声明两项设置 |
| B | `astModelToInput` | 复制两项设置 |
| B | `serializeModelRef` | 打印两项设置 |
| C | `findBlockClose`、`blockSpan` | 新增；取代 `findBlock`、`findBlockFromIndex` 和 `mutateBuilderRecipeSource` 中的循环 |
| D | `serializeModelRef` | 新增；由 `serializeRouteBody` 和 `routeDslPreview` 调用 |

生产代码的补丁在 [integration/patches/](../integration/patches/) 中。

## 附录 D. 实验配置

| 种子 | 工具 |
| --- | --- |
| EXP-03: 3001; EXP-05: 5001; EXP-06: 6001; EXP-07: 7001; EXP-08: 8001; EXP-09: 9001; EXP-10: 10001; EXP-11: 11001 到 11005; EXP-14: 14001 | Go 1.25.14, Node 25.9.0, esbuild 0.28.1, Python 3.12.9, matplotlib 3.11.2, Chromium（通过 Playwright） |

[evidence/revisions.txt](../evidence/revisions.txt) 列出完整的提交标识。

## 附录 E. 回归测试清单

| 测试 | 所属 |
| --- | --- |
| `reasoning_description_roundtrip_test.go` 以及 Go DSL 测试中的改动 | A |
| `editorRoute.test.ts`、`builder-route-model-options.spec.ts` | B |
| `dslMutations.test.ts`、`builderPageRoutingScopeSupport.stringLiterals.test.ts`、`builder-braces-in-strings.spec.ts` | C |
| `editorRoutePreview.test.ts`、`builder-route-preview.spec.ts` | D |
| `dslRouteBlock.test.ts` | 原有测试，作为对照运行 |

## 附录 F. 历史与当前的 CI 证据

| 拉取请求 | 上游检查 |
| --- | --- |
| #9011 | 起初有一个 Go 测试失败。同一测试在 `main` 上也失败，由 Xunzhuo 的 [#9021](https://github.com/vllm-project/semantic-router/pull/9021) 修复。最终版本没有失败的检查。 |
| #9246、#10250 | 最终版本没有失败的检查。 |
| #9178 | 在 `9f4cf1b89` 上：10 项检查通过，2 项中立，49 项跳过，没有失败。 |

跳过的检查属于该改动没有涉及的部分。表 11 是我们自己的结果。

## 附录 G. 负面结果

- EXP-11 没有达到零失败（第 11.6 节）。
- EXP-08 中预览与保存的条件没有达到一致（R18）。
- 预期中 B 与 C 的冲突并不存在（第 5.1 节）。
- 候选缺陷 {{rs.notReproduced}} 没有复现。

## 附录 H. 数据字典

[results/README.md](../results/README.md) 说明每个结果文件和每一列。对本报告中的每个数字，[report/numbers.json](numbers.json) 都给出其数值、单位、分子、分母、来源文件、被测版本和实验。

## 附录 I. 仍然存在的缺陷

第 15 节各条目的最小输入、观察到的结果和预期结果都在 [results/exp18/summary.json](../results/exp18/summary.json) 中。

## 附录 J. 产物完整性

`SHA256SUMS` 覆盖每个文件。`scripts/audit.py` 用另一种语言的独立代码根据原始数据行重新计数，`scripts/audit_tables.py` 检查成稿报告中的数字。[evidence/publication-audit.md](../evidence/publication-audit.md) 记录最近一次审计。

**AI 辅助。** 在作者的指导下，使用了 Anthropic 的 AI 模型 Claude 进行编程、分析和起草。
