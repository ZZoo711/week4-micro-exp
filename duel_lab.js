// 双分支方案决斗。用法：node duel_lab.js [split|regex]（默认合并 split）
// 需要 Node 16+、Git 2.32+
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');

const winnerKey = process.argv[2] || 'split';
if (!['split', 'regex'].includes(winnerKey)) {
  console.error('参数只能是 split 或 regex');
  process.exit(1);
}
const loserKey = winnerKey === 'split' ? 'regex' : 'split';
const branch = (k) => `feat/plan-${k === 'regex' ? 'a' : 'b'}-${k}`;

const lab = fs.mkdtempSync(path.join(os.tmpdir(), 'duel-'));
const repo = path.join(lab, 'repo');
fs.mkdirSync(repo);
const emptyConfig = path.join(lab, 'gitconfig');
fs.writeFileSync(emptyConfig, '');
const env = { ...process.env, GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1',
  LC_ALL: 'C', LANGUAGE: 'C' };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];

const log = [];
const say = (s = '') => { console.log(s); log.push(s); };
const title = (s) => say(`\n===== ${s} =====`);
function sh(cmd, args, expectFail = false) {
  const r = spawnSync(cmd, args, { cwd: repo, env, encoding: 'utf8' });
  if (r.error) throw r.error;
  const out = (r.stdout + r.stderr).trimEnd();
  say(`$ ${cmd === process.execPath ? 'node' : cmd} ${args.join(' ')}`);
  if (out) say(out);
  assert.strictEqual(r.status !== 0, expectFail, `命令结果与预期不符：${args.join(' ')}`);
  return out;
}
const git = (...args) => sh('git', args);
const node = (f) => sh(process.execPath, [f]);
const write = (n, s) => fs.writeFileSync(path.join(repo, n), s, 'utf8');
function commit(files, message) {
  git('add', ...files);
  git('commit', '-qm', message);
}

// 统一基准输入与期望结果
const CASES = `'use strict';
module.exports = [
  ['苹果,5.50,3', { name: '苹果', price: 5.5, qty: 3 }],
  ['  香蕉 , 2 , 10 ', { name: '香蕉', price: 2, qty: 10 }],
  ['green tea,0,1', { name: 'green tea', price: 0, qty: 1 }],
  ['', null],
  [',5,1', null],
  ['梨,5', null],
  ['梨,5,1,多余', null],
  ['梨,-5,1', null],
  ['梨,5.555,1', null],
  ['梨,abc,1', null],
  ['梨,5,0', null],
  ['梨,5,1.5', null],
];
`;
const TEST = `const assert = require('assert');
const parseLine = require('./parser');
const cases = require('./cases');
for (const [input, expected] of cases) {
  assert.deepStrictEqual(parseLine(input), expected, JSON.stringify(input));
}
console.log('正确性：' + cases.length + '/' + cases.length + ' 通过');
`;
const BENCH = `const parseLine = require('./parser');
const inputs = require('./cases').map((c) => c[0]);
const times = [];
let sink = 0;
for (let round = 0; round < 8; round++) {
  const start = process.hrtime.bigint();
  for (let i = 0; i < 20000; i++) {
    for (const s of inputs) if (parseLine(s)) sink++;
  }
  if (round > 0) times.push(Number(process.hrtime.bigint() - start) / 1e6);
}
times.sort((a, b) => a - b);
console.log('耗时中位数：' + times[3].toFixed(1) + ' ms（校验值 ' + sink + '）');
`;
const IMPL = {
  regex: `'use strict';
// 一条正则同时完成切分与校验：名称,单价,数量
const LINE = /^\\s*([^,\\s](?:[^,]*[^,\\s])?)\\s*,\\s*(\\d+(?:\\.\\d{1,2})?)\\s*,\\s*([1-9]\\d*)\\s*$/;

module.exports = function parseLine(line) {
  const m = LINE.exec(line);
  return m ? { name: m[1], price: Number(m[2]), qty: Number(m[3]) } : null;
};
`,
  split: `'use strict';
const PRICE = /^\\d+(\\.\\d{1,2})?$/; // 非负，最多两位小数
const QTY = /^[1-9]\\d*$/; // 正整数

module.exports = function parseLine(line) {
  const fields = line.split(',').map((s) => s.trim());
  if (fields.length !== 3) return null;
  const [name, price, qty] = fields;
  if (!name || !PRICE.test(price) || !QTY.test(qty)) return null;
  return { name, price: Number(price), qty: Number(qty) };
};
`,
};

try {
  title('1. 主干：先提交统一测试');
  git('init', '-q');
  git('symbolic-ref', 'HEAD', 'refs/heads/main');
  git('config', 'user.name', 'student');
  git('config', 'user.email', 'student@example.com');
  git('config', 'core.autocrlf', 'false');
  write('cases.js', CASES);
  write('test.js', TEST);
  write('bench.js', BENCH);
  commit(['cases.js', 'test.js', 'bench.js'], 'test: 统一解析用例与基准');

  title('2. 两个分支从同一起点独立实现');
  for (const k of ['regex', 'split']) {
    git('switch', '-q', '-c', branch(k), 'main');
    write('parser.js', IMPL[k]);
    commit(['parser.js'], `feat: 用 ${k} 方案解析商品行`);
  }
  git('log', '--oneline', '--graph', '--all');

  title('3. 同一输入下对比');
  for (const k of ['regex', 'split']) {
    git('switch', '-q', branch(k));
    node('test.js');
    node('bench.js');
  }
  git('diff', branch('regex'), branch('split'), '--', 'parser.js');
  git('diff', '--exit-code', branch('regex'), branch('split'), '--', 'cases.js', 'test.js', 'bench.js');

  title(`4. 合并优胜分支 ${branch(winnerKey)}`);
  git('switch', '-q', 'main');
  git('merge', '--no-ff', branch(winnerKey), '-m', `merge: 采用 ${winnerKey} 解析方案`);
  node('test.js');

  title('5. 安全删除');
  git('branch', '-d', branch(winnerKey));
  say('废弃分支未合并，-d 应当拒绝删除：');
  sh('git', ['branch', '-d', branch(loserKey)], true);
  const tip = git('rev-parse', branch(loserKey));
  const tag = `archive/plan-${loserKey}`;
  git('tag', tag, tip);
  assert.strictEqual(git('rev-parse', tag), tip);
  git('branch', '-D', branch(loserKey));
  git('show', '--stat', '--oneline', tag);

  title('6. 最终检查');
  assert.strictEqual(git('branch', '--format=%(refname:short)'), 'main');
  assert.strictEqual(git('status', '--porcelain'), '');
  git('log', '--oneline', '--graph', '--all', '--decorate');
  say('\n全部检查通过');
} catch (e) {
  say(`\n实验失败：${e.message}`);
  process.exitCode = 1;
} finally {
  say(`实验目录：${lab}`);
  fs.writeFileSync(path.join(__dirname, '决斗实验日志.txt'), '\ufeff' + log.join('\n'), 'utf8');
}
