/** 숲 속 펫의 집(버섯 오두막) + 나무 팻말("{펫이름}네 집") — 터치하면 설정이 열린다.
 * 2026-07-14부터 수채 일러스트 PNG (AI 시안 컷팅) — 팻말 글자는 이미지 위 오버레이. */
import { Animated, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useWorldTouch } from "./ForestButtons";

const HOUSE = require("../assets/forest/obj/house.png");       // 339×312
const SIGNPOST = require("../assets/forest/obj/signpost.png"); // 227×282

export default function PetHouse({
  size = 120,
  petName = "토리",
  onPress,
}: {
  size?: number;
  petName?: string;
  onPress: () => void;
}) {
  // 팻말 폭이 좁아 긴 이름은 "네 집"을 생략하고 이름만 (넘침 방지)
  const label = petName.length >= 4 ? petName.slice(0, 6) : `${petName}네 집`;
  const t = useWorldTouch(true, 2200);
  const houseW = size * 0.62;
  const signW = size * 0.36;
  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={10} style={s.wrap}>
      <Animated.View style={{ transform: [{ scale: t.scale }], flexDirection: "row", alignItems: "flex-end" }}>
        {/* 나무 팻말 + 이름 오버레이 (화살 판자 위) */}
        <View style={{ width: signW, alignItems: "center" }}>
          <Image source={SIGNPOST} style={{ width: signW, height: signW * 1.24 }} resizeMode="contain" />
          <Text
            style={[s.signText, { top: signW * 0.24, fontSize: 10.5, paddingHorizontal: signW * 0.12 }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {label}
          </Text>
        </View>
        <Image source={HOUSE} style={{ width: houseW, height: houseW * 0.92 }} resizeMode="contain" />
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center" },
  signText: {
    position: "absolute",
    fontWeight: "800",
    color: "#5A4632",
    textAlign: "center",
    width: "100%",
  },
});
