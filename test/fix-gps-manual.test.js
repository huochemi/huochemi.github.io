/**
 * 手动坐标通道（--coord）的契约单测
 *
 * 手动通道是补坐标第三条通道：在没有手机照、没有 GPX 时，用户直接指定一个固定坐标
 * 写入文件夹内全部缺坐标的照片。本测试锁住三处最容易漂的契约：
 *   ① `--coord` 的解析与互斥矩阵（判定点唯一：--coord 与 --anchor / --track / 形态
 *      参数全互斥，与 track-channel-cli.test.js 对 --track 的锁定同源）；
 *   ② `parseCoord` 的格式校验（只收 "lng,lat" 纯数字，不收 URL、不收坏值）；
 *   ③ 溯源标记 `mode=manual`（GEO_MODES 白名单接受 manual、buildGeoSourceValue 的
 *      输出形态与 ref= 存坐标串的契约）。
 *
 * 全是纯函数与常量，不读原图仓、不碰 EXIF、不依赖外部命令（AGENTS.md S1）。
 * 运行：npm run test:cli（node 内置 runner；与 CRA 的 jest 分离，见 AGENTS.md 流程 #1）
 * 计划：docs/plans/2026-12-07-manual-coordinate-channel.md
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { parseArgs, parseCoord, buildGeoSourceValue } = require('../fix-gps');

describe('parseCoord：只收 "lng,lat" 纯数字', () => {
  test('合法值解析出 {lng, lat}（整数/小数/负号/空格都接受）', () => {
    assert.deepEqual(parseCoord('113.9381961,22.2902678'), {
      lng: 113.9381961,
      lat: 22.2902678,
    });
    assert.deepEqual(parseCoord(' 112.60 , 26.80 '), { lng: 112.6, lat: 26.8 });
    assert.deepEqual(parseCoord('106.8,-6.2'), { lng: 106.8, lat: -6.2 });
  });

  test('非法格式报错：缺逗号 / 空段 / 非数字 / 越界', () => {
    assert.throws(() => parseCoord('113.93'), /格式不对/);
    assert.throws(() => parseCoord('113.93,22.29,extra'), /格式不对/);
    assert.throws(() => parseCoord(',22.29'), /格式不对/);
    assert.throws(() => parseCoord('abc,def'), /两个数字/);
    assert.throws(() => parseCoord('999,22.29'), /超出合法范围/);
    assert.throws(() => parseCoord('113.93,999'), /超出合法范围/);
  });

  test('不收 URL（Google Maps / 高德链接需用户先自己提取经纬度数字）', () => {
    assert.throws(
      () => parseCoord('https://www.google.com/maps/place/...'),
      /格式不对|两个数字/,
    );
  });
});

describe('buildGeoSourceValue：mode=manual 的溯源标记契约', () => {
  test('manual 是合法通道，ref 存坐标串本身', () => {
    const v = buildGeoSourceValue('113.9381961,22.2902678', 'manual');
    assert.ok(v.startsWith('hcm-geosource mode=manual ref=113.9381961,22.2902678 date='));
  });

  test('非法通道仍被白名单拦住（GEO_MODES 不含的值抛错）', () => {
    assert.throws(() => buildGeoSourceValue('x,y', 'nope'), /溯源通道取值非法/);
  });

  test('既有通道 anchor / gpx 仍可用（回归）', () => {
    assert.ok(buildGeoSourceValue('IMG_5858.HEIC', 'anchor').startsWith('hcm-geosource mode=anchor ref=IMG_5858.HEIC'));
    assert.ok(buildGeoSourceValue('Walking.gpx', 'gpx').startsWith('hcm-geosource mode=gpx ref=Walking.gpx'));
  });
});

describe('parseArgs：--coord 的解析与互斥矩阵', () => {
  test('--coord 命中手动通道，解析出坐标', () => {
    const a = parseArgs(['x', '--coord', '113.9381961,22.2902678']);
    assert.deepEqual(a.coord, { lng: 113.9381961, lat: 22.2902678 });
    assert.equal(a.track, false);
    assert.equal(a.anchor, false);
  });

  test('--coord 缺值 / 值以 -- 开头报错', () => {
    assert.throws(() => parseArgs(['x', '--coord']), /--coord 缺少坐标值/);
    assert.throws(() => parseArgs(['x', '--coord', '--track']), /--coord 缺少坐标值/);
  });

  test('--coord 与 --anchor / --track 互斥（三条通道必须分开跑）', () => {
    assert.throws(() => parseArgs(['x', '--coord', '113.93,22.29', '--anchor']), /必须分开跑/);
    assert.throws(() => parseArgs(['x', '--coord', '113.93,22.29', '--track']), /必须分开跑/);
  });

  test('--coord 与形态参数全互斥', () => {
    for (const extra of [
      ['--target', 'a.JPG'],
      ['--ref', 'b.HEIC'],
      ['--all', '--ref', 'b.HEIC'],
      ['--review'],
      ['--plan-stdin'],
      ['--tz', '+8'],
    ]) {
      assert.throws(
        () => parseArgs(['x', '--coord', '113.93,22.29', ...extra]),
        /--coord 不能与/,
        `--coord + ${extra.join(' ')} 应互斥`,
      );
    }
  });

  test('--coord 需要文件夹位置参数', () => {
    assert.throws(() => parseArgs(['--coord', '113.93,22.29']), /--coord 需要/);
  });

  test('--coord --yes 合法（免确认）', () => {
    assert.equal(parseArgs(['x', '--coord', '113.93,22.29', '--yes']).yes, true);
  });
});

describe('契约：npm 脚本名 = 预设 flag 的快捷方式', () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf-8'),
  );

  test('fix-gps:manual 不预置互斥 flag（--coord 需运行时带坐标值）', () => {
    assert.match(pkg.scripts['fix-gps:manual'], /^node fix-gps\.js$/);
  });
});
