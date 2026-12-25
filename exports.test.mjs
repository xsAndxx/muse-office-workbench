import assert from 'node:assert/strict';
import test from 'node:test';
import { makeFile } from './exports.mjs';

function unfoldIcs(text) {
  return text.replace(/\r\n[ \t]/g, '');
}

test('拒绝不支持的 kind 和非法 data/rows', () => {
  assert.throws(() => makeFile('pdf', {}), RangeError);
  assert.throws(() => makeFile('MD', {}), RangeError);
  assert.throws(() => makeFile('md', null), TypeError);
  assert.throws(() => makeFile('md', []), TypeError);
  assert.throws(() => makeFile('csv', { rows: 'bad' }), TypeError);
  assert.throws(() => makeFile('csv', { rows: [['ok'], 'not-row'] }), TypeError);
});

test('中文文件名安全：净化非法字符、防穿越、避开保留名、UTF-8 字节截断', () => {
  const normal = makeFile('md', { title: '2026年Q4工作总结' });
  assert.equal(normal.name, '2026年Q4工作总结.md');

  const unsafe = makeFile('md', { title: '../机密/报告:终版*?"<>|\u0000\u202E' });
  assert.equal(unsafe.name, '机密-报告-终版.md');
  assert.ok(!unsafe.name.includes('..'));
  assert.ok(!unsafe.name.includes('/'));
  assert.ok(!unsafe.name.includes('\\'));
  assert.ok(!unsafe.name.includes('\u202E'));

  const fallback = makeFile('csv', { title: '  ..///::  ' });
  assert.equal(fallback.name, 'data.csv');

  const reserved = makeFile('csv', { title: 'CON' });
  assert.equal(reserved.name, 'file-CON.csv');

  const reservedWithDot = makeFile('ics', {
    title: 'nul.meeting',
    start: '2026-12-25T09:00:00Z',
  });
  assert.equal(reservedWithDot.name, 'file-nul.meeting.ics');

  const longTitle = '中'.repeat(100) + '🚀'.repeat(10);
  const longFile = makeFile('md', { title: longTitle });
  assert.ok(Buffer.byteLength(longFile.name, 'utf8') <= 123);
  assert.ok(!/[\uD800-\uDFFF]/.test(longFile.name.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')));
  assert.ok(longFile.name.endsWith('.md'));
});

test('Markdown 导出包含标题、时间、正文和转义表格', () => {
  const file = makeFile('md', {
    title: '周会纪要\n第一版',
    text: '讨论内容如下\r\n下周跟进。',
    start: '2026-12-25T10:00:00+08:00',
    end: '2026-12-25T11:30:00+08:00',
    rows: [
      ['事项', '备注'],
      ['A|B', '第一行\n第二行'],
      ['C\\|D'],
    ],
  });

  assert.equal(file.mime, 'text/markdown; charset=utf-8');
  assert.equal(file.name, '周会纪要-第一版.md');
  assert.equal(
    file.body,
    [
      '# 周会纪要 第一版',
      '时间：2026-12-25T10:00:00+08:00 至 2026-12-25T11:30:00+08:00',
      '讨论内容如下\n下周跟进。',
      '| 事项 | 备注 |\n| --- | --- |\n| A\\|B | 第一行<br>第二行 |\n| C\\\\\\|D |  |',
    ].join('\n\n') + '\n',
  );
});

test('CSV 防公式注入并按 RFC 4180 转义', () => {
  const file = makeFile('csv', {
    title: '报销明细',
    rows: [
      ['名称', '表达式', '金额', '备注'],
      ['eq', '=SUM(A1:A2)', 120.5, '含,逗号'],
      ['plus', '+cmd|\' /C calc\'!A0', -42, '含"引号"'],
      ['minus', '-1+1', -0, '多行\n说明'],
      ['at', '@SUM(1+1)', true, null],
      ['tab', '\t=1+1', false, undefined],
      ['cr', '\r=1+1', '  =2+2', '\uFEFF@x'],
      ['lf', '\n=3+3', '-Infinity', '-100'],
    ],
  });

  assert.equal(file.name, '报销明细.csv');
  assert.equal(file.mime, 'text/csv; charset=utf-8');
  assert.equal(
    file.body,
    [
      '名称,表达式,金额,备注',
      'eq,\'=SUM(A1:A2),120.5,"含,逗号"',
      'plus,\'+cmd|\' /C calc\'!A0,-42,"含""引号"""',
      'minus,\'-1+1,0,"多行\n说明"',
      'at,\'@SUM(1+1),true,',
      'tab,\'\t=1+1,false,',
      'cr,"\'\r=1+1",\'  =2+2,\'\uFEFF@x',
      'lf,"\'\n=3+3",\'-Infinity,\'-100',
    ].join('\r\n') + '\r\n',
  );
});

test('CSV 未传 rows 时回退为键值表，显式空数组返回空串', () => {
  const fallback = makeFile('csv', {
    title: '=危险标题',
    text: '说明',
    start: '2026-12-25T10:00:00Z',
  });
  assert.equal(
    fallback.body,
    'field,value\r\ntitle,\'=危险标题\r\ntext,说明\r\nstart,2026-12-25T10:00:00Z\r\n',
  );

  const empty = makeFile('csv', { title: '空表', rows: [] });
  assert.equal(empty.name, '空表.csv');
  assert.equal(empty.body, '');
});

test('ICS 处理时区转换、跨日跨年、文本转义与 UTF-8 安全折行', () => {
  const data = {
    title: '重要;会议,第\\1场\n同步',
    text: '议程：1,2;3\\4\r\n' + '中文长描述'.repeat(25),
    start: '2026-01-01T02:00:00+08:00',
    end: '2026-01-01T03:30:00+08:00',
  };

  const first = makeFile('ics', data);
  const second = makeFile('ics', data);

  assert.deepEqual(first, second);
  assert.equal(first.mime, 'text/calendar; charset=utf-8');
  assert.ok(first.body.endsWith('\r\n'));

  const physicalLines = first.body.slice(0, -2).split('\r\n');
  for (const line of physicalLines) {
    assert.ok(
      Buffer.byteLength(line, 'utf8') <= 75,
      `ICS 行超过 75 字节: ${Buffer.byteLength(line, 'utf8')} -> ${line}`,
    );
  }
  assert.ok(physicalLines.some((line) => line.startsWith(' ')), '长中文行应当触发折行');

  const unfolded = unfoldIcs(first.body);
  assert.match(unfolded, /\r\nDTSTAMP:20251231T180000Z\r\n/);
  assert.match(unfolded, /\r\nDTSTART:20251231T180000Z\r\n/);
  assert.match(unfolded, /\r\nDTEND:20251231T193000Z\r\n/);
  assert.match(unfolded, /\r\nSUMMARY:重要\\;会议\\,第\\\\1场\\n同步\r\n/);
  assert.ok(unfolded.includes(`DESCRIPTION:议程：1\\,2\\;3\\\\4\\n${'中文长描述'.repeat(25)}\r\n`));
});

test('ICS 支持浮动时间与纯日期全天事件，跨偏移量比较正确', () => {
  const crossTz = makeFile('ics', {
    title: '跨时区',
    start: '2026-12-25T10:00:00+08:00',
    end: '2026-12-25T03:00:00Z',
  });
  const crossTzUnfolded = unfoldIcs(crossTz.body);
  assert.match(crossTzUnfolded, /DTSTART:20261225T020000Z/);
  assert.match(crossTzUnfolded, /DTEND:20261225T030000Z/);

  const floating = makeFile('ics', {
    title: '本地浮动时间',
    start: '2026-12-25T10:00:00',
    end: '2026-12-25T11:00:00',
  });
  const floatingUnfolded = unfoldIcs(floating.body);
  assert.match(floatingUnfolded, /DTSTART:20261225T100000\r\n/);
  assert.match(floatingUnfolded, /DTEND:20261225T110000\r\n/);
  assert.match(floatingUnfolded, /DTSTAMP:20261225T100000Z\r\n/);

  const allDay = makeFile('ics', {
    title: '元旦',
    start: '2027-01-01',
    end: '2027-01-02',
  });
  const allDayUnfolded = unfoldIcs(allDay.body);
  assert.match(allDayUnfolded, /DTSTART;VALUE=DATE:20270101\r\n/);
  assert.match(allDayUnfolded, /DTEND;VALUE=DATE:20270102\r\n/);
});

test('ICS 和 Markdown 拒绝无效日期与非法时间区间', () => {
  const invalidCases = [
    { start: undefined },
    { start: '' },
    { start: 'not-a-date' },
    { start: '2026-02-29T10:00:00Z' },
    { start: '2026-04-31' },
    { start: '2026-13-01T00:00:00Z' },
    { start: '2026-12-25T24:00:00Z' },
    { start: '2026-12-25T10:60:00Z' },
    { start: '2026-12-25T10:00:00+25:00' },
    { start: '2026-12-25T10:00:00Z', end: 'bad-end' },
    { start: '2026-12-25T10:00:00Z', end: '' },
    { start: '2026-12-25T10:00:00Z', end: '2026-12-25T10:00:00Z' },
    { start: '2026-12-25T10:00:00+08:00', end: '2026-12-25T01:30:00Z' },
    { start: '2026-12-25', end: '2026-12-26T00:00:00Z' },
    { start: '2026-12-25T10:00:00', end: '2026-12-25T11:00:00Z' },
    { start: '0001-01-01T00:00:00+08:00' },
  ];

  for (const data of invalidCases) {
    assert.throws(() => makeFile('ics', data), Error, `应当拒绝: ${JSON.stringify(data)}`);
  }

  assert.throws(() => makeFile('md', { start: '2026-02-30' }), RangeError);
  assert.throws(
    () => makeFile('md', { start: '2026-12-25T10:00:00Z', end: '2026-12-25T09:00:00Z' }),
    RangeError,
  );
});

test('不修改输入对象与 rows 数组', () => {
  const rows = [['a', '=1'], ['b', '2']];
  const data = { title: '不变性', text: '测试', rows, start: '2026-12-25T10:00:00Z' };
  const snapshot = structuredClone(data);

  makeFile('md', data);
  makeFile('csv', data);
  makeFile('ics', data);

  assert.deepEqual(data, snapshot);
});
