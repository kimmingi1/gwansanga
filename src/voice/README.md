# 음성 (아직 없음)

여기에 마이크 입력(음성 인식)과 관상가 목소리(음성 합성)를 둔다. 엔진은 [docs/DECISIONS.md](../../docs/DECISIONS.md) 3, 4번을 정한 뒤에 고른다.

연결 방법은 정해져 있다. 질문이 들어오면 주제를 골라 호스트에 알린다.

```js
host.apply("questionAsked", { topic: "money" }); // character | money | love | timing | bond
```

풀이가 끝나면 `host.apply("answerDone")`, 한동안 조용하면 `host.apply("silence")`. 주제 목록은 `public/js/config.js`의 `TOPICS`.
