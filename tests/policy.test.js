"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Policy = require("../src/policy.js");

test("parses YouTube watch URL and locks strictly to that video", () => {
  const policy = Policy.parsePolicy("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s");
  assert.equal(policy.kind, "youtube");
  assert.equal(policy.videoId, "dQw4w9WgXcQ");
  assert.equal(policy.canonicalUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

  assert.equal(
    Policy.isUrlAllowed(policy, "https://m.youtube.com/watch?v=dQw4w9WgXcQ&pp=123"),
    true
  );
  assert.equal(
    Policy.isUrlAllowed(policy, "https://www.youtube.com/watch?v=aaaaaaaaaaa"),
    false
  );
  assert.equal(Policy.isUrlAllowed(policy, "https://www.youtube.com/"), false);
  assert.equal(Policy.isUrlAllowed(policy, "about:addons"), false);
});

test("parses youtu.be and YouTube Shorts URLs", () => {
  const shortLink = Policy.parsePolicy("https://youtu.be/dQw4w9WgXcQ?si=xyz");
  assert.equal(shortLink.kind, "youtube");
  assert.equal(shortLink.canonicalUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

  const shorts = Policy.parsePolicy("https://youtube.com/shorts/abcDEF12345");
  assert.equal(shorts.kind, "youtube");
  assert.equal(shorts.canonicalUrl, "https://www.youtube.com/shorts/abcDEF12345");
  assert.equal(
    Policy.isUrlAllowed(shorts, "https://www.youtube.com/shorts/abcDEF12345"),
    true
  );
  assert.equal(
    Policy.isUrlAllowed(shorts, "https://www.youtube.com/shorts/zzzzzzzzzzz"),
    false
  );
});

test("locks a single general web page", () => {
  const policy = Policy.parsePolicy("https://tr.wikipedia.org/wiki/G%C3%BCne%C5%9F_Sistemi");
  assert.equal(policy.kind, "single_page");

  assert.equal(
    Policy.isUrlAllowed(policy, "https://tr.wikipedia.org/wiki/G%C3%BCne%C5%9F_Sistemi#Gezegenler"),
    true
  );
  assert.equal(
    Policy.isUrlAllowed(policy, "https://tr.wikipedia.org/wiki/D%C3%BCnya"),
    false
  );
  assert.equal(Policy.isUrlAllowed(policy, "https://google.com/"), false);
});

test("rejects internal browser pages and dangerous schemes", () => {
  assert.equal(Policy.parsePolicy("about:newtab"), null);
  assert.equal(Policy.parsePolicy("about:addons"), null);
  assert.equal(Policy.parsePolicy("moz-extension://abc/popup.html"), null);
  assert.equal(Policy.parsePolicy("javascript:alert(1)"), null);
  assert.equal(Policy.parsePolicy("file:///C:/test.html"), null);
});

test("validates and hashes PIN deterministically", async () => {
  assert.equal(Policy.validatePin("1234"), true);
  assert.equal(Policy.validatePin("12345678"), true);
  assert.equal(Policy.validatePin("123"), false);
  assert.equal(Policy.validatePin("123456789"), false);
  assert.equal(Policy.validatePin("12ab"), false);

  const h1 = await Policy.hashPin("1234");
  const h2 = await Policy.hashPin("1234");
  const h3 = await Policy.hashPin("4321");
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});
