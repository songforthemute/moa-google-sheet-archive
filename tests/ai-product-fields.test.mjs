import test from "node:test";
import assert from "node:assert/strict";
import { groundedSuggestions } from "../src/ai-evidence.js";
import { joinProductRows, suggestionFields } from "../src/ai-product-fields.js";
import { newArchivePage } from "../src/free-entry.js";
import { labels } from "../src/model.js";

test("suggestions use only objective blank fields and retain the Lush sale-price exception", () => {
  assert.deepEqual(suggestionFields({kind: "buy", list: 0, brand: "ABC"}, ["minor"]), ["name","option","price","major"]);
  const scent = suggestionFields({kind: "scent", url:"https://www.lush.co.kr/m/products/view/123"}, []);
  assert.deepEqual(scent, ["name","brand","option","list"]);
  for (const kind of ["food","film","scent","buy"]) {
    for (const key of suggestionFields({kind}, [])) assert.ok(labels[key] || key === "option");
    for (const personal of ["rating","visit","status","spending","note","review","impression"])
      assert.ok(!suggestionFields({kind}, []).includes(personal));
  }
});

test("product row labels support split text, native archive categories and selected options", () => {
  const lines = ["봄 셔츠", "정상가","29,000","원","할인가: 24,000원","선택 옵션","블루 / M","카테고리: 여성 의류 > 셔츠"];
  const page = newArchivePage("buy","ai",{url:"https://example.com/shirt",lines});
  const fields=suggestionFields(page.draft,[]);
  const found=groundedSuggestions('{"name":"봄 셔츠","major":"패션/잡화","majorSource":"여성 의류","price":"3000","rating":"5"}', fields,page.aiEvidence);
  assert.deepEqual(Object.fromEntries(Object.entries(found).map(([k,v])=>[k,v.value])),{
    list:"29000",price:"24000",option:"블루 / M",minor:"셔츠",major:"패션/잡화",name:"봄 셔츠"
  });
  assert.match(found.price.line,/할인가: 24,000원/);
  assert.match(found.major.line,/여성 의류 > 셔츠/);
});

test("reject unsupported roles, fees, ranges, conflicts and ungrounded category mappings",()=>{
  const lines=joinProductRows(["쿠폰 적용 예상가: 12,000원","정상가 2,000원~","할인가 3,000원","할인가 4,000원","배송비: 2,000원","색상: 그린","카테고리: 셔츠","추천 상품","정상가 8,000원"]);
  const found=groundedSuggestions('{"major":"패션/잡화","majorSource":"의류","list":"2000","price":"3000","option":"그린"}', ["major","list","price","option"], lines);
  assert.deepEqual(found,{});
  assert.deepEqual(groundedSuggestions("{}",["list"],["정상가: 12,00원","정상가: 100 USD"]),{});
});

test("톡딜 상품 근거와 추정 후보를 분리하고 검색 폼과 개인 혜택가는 제외한다", () => {
  const fields = ["name","brand","option","list","price","major","minor"];
  const raw = ["카테고리","검색 폼","카테고리: 식품 > 돼지고기 > 국내산 돈육",
    "스토어명: 도드람한돈","상품명: 국내산 도드람한돈 삼겹살 외 8종 (택1)",
    "정가","33,000","원","톡딜가","23,400","원","최대혜택가","17,780","원"];
  const lines = joinProductRows(raw);
  const found = groundedSuggestions("{}", fields, lines);
  assert.deepEqual(Object.fromEntries(Object.entries(found).map(([k,v])=>[k,v.value])), {
    name:"국내산 도드람한돈 삼겹살 외 8종 (택1)", brand:"도드람한돈", minor:"국내산 돈육",
    major:"식품/음료", list:"33000", price:"23400",
  });
  assert.ok(found.brand.inferred && found.major.inferred);
  assert.deepEqual(groundedSuggestions('{"brand":"판매점"}', fields,
    ["스토어명: 판매점","최대혜택가: 17,780원","카테고리: 검색 폼"]), {});
  const inferred = groundedSuggestions('{"major":"먹거리","majorSource":"삼겹살"}', ["major"], lines, ["먹거리"]);
  assert.equal(inferred.major.value,"먹거리");
  assert.ok(inferred.major.inferred);
});
