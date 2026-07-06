/**
 * 오늘의 동화 (한방 A) — 펫이 내 하루를 작은 동화로 살아낸다.
 * 근거: 투영 돌봄(self-distancing) — 내 하루를 3인칭 이야기로 보면 아프지 않게 소화된다.
 * 그림책 스타일: 한 장면씩 탭으로 넘긴다.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { api, Tale, TaleStatus } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";
import PetSprite from "./PetSprite";

export default function TaleOverlay({
  petName,
  petSpecies,
  onClose,
}: {
  petName: string;
  petSpecies: string;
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

  useEffect(() => {
    api.taleToday().then(setStatus).catch(() => setError("동화책을 펼 수 없었어요"));
  }, []);

  const generate = async () => {
    setGenerating(true);
    setError(null);
    try {
      setStatus(await api.taleGenerate());
    } catch {
      setError("동화가 잘 써지지 않았어요. 잠시 후 다시 해주세요.");
    } finally {
      setGenerating(false);
    }
  };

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
            <Text style={s.intro}>{petName}가 오늘의 동화를 쓰고 있어요…</Text>
          </>
        ) : !tale ? (
          <>
            <Text style={s.cover}>📖</Text>
            {status?.reason === "ready" ? (
              <>
                <Text style={s.title}>오늘의 동화</Text>
                <Text style={s.intro}>
                  오늘 네 하루를, {petName}가 숲에서 겪은{"\n"}작은 이야기로 다시 써줄게요.
                </Text>
                <Pressable style={s.btn} onPress={generate}>
                  <Text style={s.btnText}>동화 만들기</Text>
                </Pressable>
              </>
            ) : status?.reason === "no_checkin" ? (
              <Text style={s.intro}>오늘의 기록이 아직 없어요.{"\n"}체크인을 하면 동화 재료가 생겨요.</Text>
            ) : status?.reason === "weekly_limit" ? (
              <Text style={s.intro}>이번 주의 동화는 이미 만났어요.{"\n"}다음 주에 새 이야기로 만나요.</Text>
            ) : (
              <Text style={s.intro}>오늘은 이야기 대신,{"\n"}{petName}가 조용히 곁에 있을게요. 🌿</Text>
            )}
            {status?.reason !== "ready" && (
              <Pressable style={s.btn} onPress={onClose}>
                <Text style={s.btnText}>알겠어</Text>
              </Pressable>
            )}
            <Pressable onPress={openShelf} hitSlop={8}>
              <Text style={s.shelfLink}>📚 지난 이야기 보기</Text>
            </Pressable>
          </>
        ) : page === -1 ? (
          <>
            <Text style={s.cover}>📖</Text>
            <Text style={s.title}>{tale.title}</Text>
            <Text style={s.byline}>{petName}가 살아본 오늘</Text>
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
        {(tale || status?.reason === "ready") && (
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
    elevation: 60,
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
  title: { fontSize: 19, fontWeight: "800", color: colors.text, textAlign: "center" },
  byline: { fontSize: 12.5, color: colors.subtext },
  intro: { fontSize: 14.5, color: colors.subtext, textAlign: "center", lineHeight: 22 },
  pageNum: { fontSize: 11.5, color: colors.subtext },
  scene: {
    fontSize: 16.5,
    color: colors.text,
    textAlign: "center",
    lineHeight: 27,
    marginVertical: 6,
  },
  hint: { fontSize: 12.5, color: colors.subtext },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingHorizontal: 34,
    paddingVertical: 12,
    marginTop: 6,
  },
  btnText: { color: colors.primaryText, fontWeight: "700", fontSize: 14.5 },
  shelfLink: { fontSize: 12.5, color: colors.subtext, textDecorationLine: "underline", padding: 4 },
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
  shelfTitle: { fontSize: 14.5, color: colors.text, fontWeight: "600", flex: 1 },
  closeX: { position: "absolute", top: 14, right: 16 },
  closeXText: { fontSize: 15, color: colors.subtext, fontWeight: "700" },
});
