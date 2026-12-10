import assert from "node:assert/strict";
import test from "node:test";
import { baseDraft, canOpenArchiveURL, canonical, sourceOf } from "../src/model.js";

const cases = [
  ["쿠팡", "https://mc.coupang.com/vp/products/2?vendorItemId=9", "buy"],
  ["러쉬", "https://lush.co.kr/m/products/view/3", "buy"],
  ["무인양품", "https://mujikorea.co.kr/products/view/2", "buy"],
  ["유니클로", "https://www.uniqlo.com/kr/ko/products/3", "buy"],
  ["네이버 스마트스토어", "https://m.smartstore.naver.com/shop/products/2", "buy"],
  ["네이버 브랜드스토어", "https://m.brand.naver.com/shop/products/2", "buy"],
  ["무신사", "https://www.musinsa.com/products/2", "buy"],
  ["서플라이루트", "https://m.supplyroute.co.kr/product/detail.html?product_no=2", "buy"],
  ["올리브영", "https://m.oliveyoung.co.kr/m/G.do?goodsNo=A0001", "buy"],
  ["네이버 지도", "https://m.place.naver.com/restaurant/2/menu", "food"],
  ["카카오맵", "https://place.map.kakao.com/2", "food"],
  ["Google 지도", "https://www.google.com/maps?cid=2", "food"],
];

test("all supported sources preserve their label, archive kind and canonical identity", () => {
  for (const [label, url, kind] of cases) {
    assert.equal(sourceOf(url), label);
    assert.equal(baseDraft(url).kind, kind);
    assert.equal(canOpenArchiveURL(url), true);
    assert.equal(sourceOf(canonical(url)), label);
    assert.equal(canonical(canonical(url)), canonical(url));
  }
});

test("only open Maps share links for navigation and reject lookalike or credentialed store URLs", () => {
  const share = "https://maps.app.goo.gl/k7k3TM";
  assert.equal(canOpenArchiveURL(share), true);
  assert.equal(sourceOf(share), null);
  for (const url of ["http://lush.co.kr/products/view/1", "https://lush.co.kr.example.org/products/view/1",
    "https://user@lush.co.kr/products/view/1", "https://lush.co.kr:8888/products/view/1"]) {
    assert.equal(canOpenArchiveURL(url), false);
  }
});
