/**
 * 동화 '아침 도착' (한방 A + 무디 편지 이식) — 어제의 기록이 밤사이 동화가 되어
 * 아침에 편지로 도착한다. 죄책감 없이 기대감만 주는 진행형 리워드.
 * 근거: 투영 돌봄(self-distancing) — 내 하루를 3인칭 이야기로 보면 아프지 않게 소화된다.
 * 그림책 스타일: 한 장면씩 탭으로 넘긴다.
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { api, Tale, TaleStatus } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";
import PetSprite from "./PetSprite";

export default function TaleOverlay({
  petName,
  petSpecies,
  nickname,
  onClose,
}: {
  petName: string;
  petSpecies: string;
  nickname?: string | null;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<TaleStatus | null>(null);
  const [generating, setGenerating] = useState(false);
  const [page, setPage] = useState(-1); // -1 = 표지
  const [error, setError] = useState<string | null>(null);
  const [shelf, setShelf] = useState<{ date: string; title: string; scenes: string[] }[] | null>(null);
  const [reading, setReading] = useState<Tale | null>(null); // 책장에서 고른 지난 이야기

  const openShelf = async () => {
    try {
      setShelf(await api.taleHistory());
    } catch {
      setShelf([]);
    }
  };

  // 도착분이 아직 안 써졌으면(백그라운드 미스) 여기서 마저 쓴다 — 사용자에겐
  // '숲의 밤이 마저 쓰는 중'으로 보인다 (버튼 없음 = 도착 프레임 유지)
  const finishingRef = useRef(false);
  useEffect(() => {
    api
      .taleToday()
      .then((st) => {
        setStatus(st);
        if (st.reason === "arriving" && !finishingRef.current) {
          finishingRef.current = true;
          setGenerating(true);
          api
            .taleGenerate()
            .then(setStatus)
            .catch(() => setError("이야기가 아직 도착하지 못했어요. 잠시 후 다시 열어주세요."))
            .finally(() => setGenerating(false));
        }
      })
      .catch(() => setError("동화책을 펼 수 없었어요"));
  }, []);

  const tale: Tale | null = reading ?? status?.tale ?? null;
  const lastPage = tale ? tale.scenes.length - 1 : 0;

  return (
    <View style={s.dim}>
      <Pressable style={s.card} onPress={() => {
        if (tale && page < lastPage) setPage(page + 1);
      }}>
        {shelf !== null ? (
          <>
            <Text style={s.title}>📚 지난 이야기</Text>
            {shelf.length === 0 ? (
              <Text style={s.intro}>아직 모아둔 이야기가 없어요.</Text>
            ) : (
              shelf.map((t) => (
                <Pressable
                  key={t.date}
                  style={s.shelfRow}
                  onPress={() => {
                    setReading({ title: t.title, scenes: t.scenes });
                    setPage(-1);
                    setShelf(null);
                  }}
                >
                  <Text style={s.shelfDate}>{t.date.slice(5).replace("-", "/")}</Text>
                  <Text style={s.shelfTitle}>{t.title}</Text>
                </Pressable>
              ))
            )}
            <Pressable style={s.btn} onPress={() => setShelf(null)}>
              <Text style={s.btnText}>돌아가기</Text>
            </Pressable>
          </>
        ) : !status && !error ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: 50 }} />
        ) : error ? (
          <>
            <Text style={s.intro}>{error}</Text>
            <Pressable style={s.btn} onPress={onClose}>
              <Text style={s.btnText}>닫기</Text>
            </Pressable>
          </>
        ) : generating ? (
          <>
            <PetSprite species={petSpecies} quadrant="positive_low" size={80} />
            <ActivityIndicator color={colors.primary} />
            <Text style={s.intro}>숲의 밤이 이야기를 마저 쓰고 있어요…</Text>
          </>
        ) : !tale ? (
          <>
            <Text style={s.cover}>{status?.brewing ? "🌙" : "📖"}</Text>
            {status?.reason === "weekly_limit" ? (
              <Text style={s.intro}>이번 주의 편지는 이미 도착했어요.{"\n"}다음 주 아침, 새 이야기로 만나요.</Text>
            ) : status?.reason === "rest" ? (
              <Text style={s.intro}>지난 하루는 이야기 대신,{"\n"}{petName}가 조용히 곁에 있을게요. 🌿</Text>
            ) : status?.brewing ? (
              <>
                <Text style={s.title}>동화가 되는 중</Text>
                <Text style={s.intro}>
                  오늘의 기록이 밤사이{"\n"}작은 동화가 되고 있어요.{"\n"}내일 아침, 벤치에서 만나요.
                </Text>
              </>
            ) : (
              <Text style={s.intro}>
                오늘 마음을 기록하면{"\n"}밤사이 작은 동화가 되어{"\n"}내일 아침 여기 도착해요.
              </Text>
            )}
            <Pressable style={s.btn} onPress={onClose}>
              <Text style={s.btnText}>알겠어</Text>
            </Pressable>
            <Pressable onPress={openShelf} hitSlop={8}>
              <Text style={s.shelfLink}>📚 지난 이야기 보기</Text>
            </Pressable>
          </>
        ) : page === -1 ? (
          <>
            {/* 편지 도착 표지 — 무디 편지지 문법 (To/From·도장) */}
            {!reading && <Text style={s.arrivedTag}>🌙 밤사이 숲에서 편지가 왔어요</Text>}
            <View style={s.letter}>
              <Text style={s.letterTo}>To. {nickname || "너에게"}</Text>
              <Text style={s.title}>{tale.title}</Text>
              <Text style={s.byline}>
                {reading ? `${petName}가 살아본 그날` : `${petName}가 살아본 너의 어제`}
              </Text>
              <Text style={s.letterFrom}>From. {petName} 🐾</Text>
            </View>
            <Pressable style={s.btn} onPress={() => setPage(0)}>
              <Text style={s.btnText}>펼치기</Text>
            </Pressable>
            <Pressable onPress={openShelf} hitSlop={8}>
              <Text style={s.shelfLink}>📚 지난 이야기 보기</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={s.pageNum}>{page + 1} / {tale.scenes.length}</Text>
            <PetSprite species={petSpecies} quadrant={page === lastPage ? "positive_low" : "neutral"} size={76} />
            <Text style={s.scene}>{tale.scenes[page]}</Text>
            {page < lastPage ? (
              <Text style={s.hint}>탭해서 다음 장 →</Text>
            ) : (
              <Pressable style={s.btn} onPress={onClose}>
                <Text style={s.btnText}>덮기 — 고마워 {petName} 🌙</Text>
              </Pressable>
            )}
          </>
        )}
        {tale && (
          <Pressable onPress={onClose} hitSlop={10} style={s.closeX}>
            <Text style={s.closeXText}>✕</Text>
          </Pressable>
        )}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#00000077",
    alignItems: "center",
    justifyContent: "center",
    padding: 26,
    zIndex: 60,
    elevation: 30, // Android — elevation 있는 형제(폴라로이드)보다 위
  },
  card: {
    width: "100%",
    minHeight: 300,
    backgroundColor: "#FFFDF6",
    borderRadius: 20,
    padding: 26,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    ...shadow,
  },
  cover: { fontSize: 42 },
  title: { fontSize: 20, fontWeight: "800", color: colors.text, textAlign: "center" },
  byline: { fontSize: 12, color: colors.subtext },
  // 편지지 — 크림 바탕 + 점선 테두리 (스캘럽의 저비용 대체), To/From 정렬
  arrivedTag: { fontSize: 13, fontWeight: "700", color: "#8A6A4E" },
  letter: {
    alignSelf: "stretch",
    backgroundColor: "#FFF8E9",
    borderWidth: 1.5,
    borderColor: "#E5D5B4",
    borderStyle: "dashed",
    borderRadius: 14,
    paddingVertical: 20,
    paddingHorizontal: 18,
    alignItems: "center",
    gap: 8,
  },
  letterTo: { alignSelf: "flex-start", fontSize: 13, color: "#8A6A4E", fontWeight: "700" },
  letterFrom: { alignSelf: "flex-end", fontSize: 13, color: "#8A6A4E", fontWeight: "700" },
  intro: { fontSize: 15, color: colors.subtext, textAlign: "center", lineHeight: 22 },
  pageNum: { fontSize: 12, color: colors.subtext },
  scene: {
    fontSize: 16,
    color: colors.text,
    textAlign: "center",
    lineHeight: 27,
    marginVertical: 6,
  },
  hint: { fontSize: 12, color: colors.subtext },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingHorizontal: 34,
    paddingVertical: 12,
    marginTop: 6,
  },
  btnText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  shelfLink: { fontSize: 12, color: colors.subtext, textDecorationLine: "underline", padding: 4 },
  shelfRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    alignSelf: "stretch",
    backgroundColor: "#F7F0DF",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  shelfDate: { fontSize: 12, color: colors.subtext, fontWeight: "700" },
  shelfTitle: { fontSize: 15, color: colors.text, fontWeight: "600", flex: 1 },
  closeX: { position: "absolute", top: 14, right: 16 },
  closeXText: { fontSize: 15, color: colors.subtext, fontWeight: "700" },
});
