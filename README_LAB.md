# Git 微实验：双分支方案决斗（第四周）

## 目录结构

- `duel_lab.js`：自包含的分支决斗实验脚本。在临时仓库里让 `regex`（单条正则）与 `split`（逗号切分 + 逐字段校验）两种解析方案从同一主干分叉实现，用同一套测试与基准对比后合并优胜分支，并把落败分支打 tag 归档后安全删除；无需网络与第三方依赖

脚本每次运行会在系统临时目录下新建 `duel-XXXXXX/`（内含 `repo/` 实验仓库与空 `gitconfig`），并在脚本同目录写出 `决斗实验日志.txt`。

## 环境要求

- Node.js 16+（已用 Node 22.23.4 在 Windows 10 22H2 实测）
- Git 2.32+（已用 Git 2.55.0.windows.3 实测；用到 `git switch -c`、`git merge --no-ff`、`git tag`、`branch --format`）

## 实验步骤

```bash
node duel_lab.js          # 默认以 split 为优胜分支
node duel_lab.js regex    # 以 regex 为优胜分支
```

参数只能是 `split` 或 `regex`，否则打印 `参数只能是 split 或 regex` 并以退出码 1 结束。

预期末尾输出：

```text
===== 6. 最终检查 =====
$ git branch --format=%(refname:short)
main
$ git status --porcelain
$ git log --oneline --graph --all --decorate
*   e376fbc (HEAD -> main) merge: 采用 split 解析方案
|\
| * bf1a520 feat: 用 split 方案解析商品行
|/
| * aabc5b5 (tag: archive/plan-regex) feat: 用 regex 方案解析商品行
|/
* c6a83c0 test: 统一解析用例与基准

全部检查通过
实验目录：C:\Users\...\Temp\duel-XXXXXX
```

脚本同时生成带 BOM 的 `决斗实验日志.txt`；退出码 0 表示全部断言通过，失败时为 1 且日志记录 `实验失败：<原因>`。

## 实验内容与流程

| 步骤 | 操作 | 观察点 |
|---|---|---|
| 1 统一基准 | `main` 上提交 `cases.js`（12 条解析用例与期望）、`test.js`（逐条 `deepStrictEqual`）、`bench.js`（预热 1 轮 + 7 轮计时取中位数，每轮 20000 × 12 次解析） | 先定题、再写实现，保证两个方案做的是同一道题 |
| 2 分叉实现 | `git switch -c feat/plan-a-regex main` 写单正则版 `parser.js`；再从 `main` 切 `feat/plan-b-split` 写切分校验版 | 两分支各自只有一个 `parser.js` 提交 |
| 3 同输入对比 | 分别 `node test.js`、`node bench.js`；`git diff` 看两份 `parser.js`；`git diff --exit-code` 断言 `cases.js`/`test.js`/`bench.js` 两分支完全一致 | 两边正确性均为 12/12；基准只作参考、不做断言避免拼机器性能 |
| 4 合并优胜 | `git switch main` → `git merge --no-ff <winner>` → 再测一次 `node test.js` | `--no-ff` 保留「这是被采纳的分支」这一事实 |
| 5 安全删除 | `git branch -d <winner>`；对未合并的败者 `git branch -d` 断言被拒；把败者 tip 打 tag `archive/plan-<loser>` 并断言 tag 指向同一提交；再 `git branch -D <loser>`；`git show --stat --oneline archive/...` | 代码仍可经 tag 找回，分支列表保持干净 |
| 6 最终检查 | 断言本地分支只剩 `main`、`status --porcelain` 为空，打印带装饰的提交图 | 淘汰不等于销毁 |

## 两种实现要点

- `regex`：`/^\s*([^,\s](?:[^,]*[^,\s])?)\s*,\s*(\d+(?:\.\d{1,2})?)\s*,\s*([1-9]\d*)\s*$/` 一条正则同时完成切分与校验，单价非负最多两位小数，数量正整数
- `split`：`line.split(',').map(s => s.trim())`，要求恰好 3 段、名称非空、单价匹配 `^\d+(\.\d{1,2})?$`、数量匹配 `^[1-9]\d*$`

用例覆盖：正常行、带空格行、零元商品、空串、缺字段、多字段、负单价、三位小数、非数字单价、数量为 0、数量为小数等 12 条，非法输入统一返回 `null`。

## Windows 实测数据（仅本机参考）

- `split` 模式与 `regex` 模式退出码均为 0，12/12 用例全部通过
- 计时中位数（本机）：`regex` 约 9.0 ms，`split` 约 20.6 ms
- 全程无 Windows 特有报错：`spawnSync` 传参数数组不经过 shell；`core.autocrlf=false` 避免换行符差异；`LC_ALL=C`、`LANGUAGE=C` 稳定终端输出

## 已知注意点

1. 直接在脚本所在目录运行会把 `决斗实验日志.txt` 写进该目录；
2. 系统临时目录下的 `duel-*` 不会自动清理，便于事后检查；
3. 基准耗时随机器变化，脚本不对耗时做断言，优胜者由命令行参数指定；
4. `feat/plan-a-*` 对应 `regex`、`feat/plan-b-*` 对应 `split`，只是命名习惯。
