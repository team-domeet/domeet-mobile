import type { LocationGeocodedAddress } from 'expo-location';
import type { ProfileOptions } from './signup-options';

const provinceAliases: Record<string, string> = {
  서울: '서울특별시', 부산: '부산광역시', 대구: '대구광역시',
  인천: '인천광역시', 광주: '광주광역시', 대전: '대전광역시',
  울산: '울산광역시', 세종: '세종특별자치시', 경기: '경기도',
  강원: '강원특별자치도', 강원도: '강원특별자치도',
  충북: '충청북도', 충남: '충청남도', 전북: '전북특별자치도',
  전라북도: '전북특별자치도', 전남: '전라남도',
  경북: '경상북도', 경남: '경상남도',
  제주: '제주특별자치도', 제주도: '제주특별자치도',
};

function tokens(value: string) {
  return value.normalize('NFKC').split(/[\s,()/]+/).filter(Boolean)
    .map((token) => provinceAliases[token] ?? token);
}

export function matchSignupRegion(regions: ProfileOptions['regions'], addresses: LocationGeocodedAddress[]) {
  const matches = regions.filter(({ label }) => {
    const required = tokens(label);
    return required.length >= 2 && addresses.some((address) => {
      if (address.isoCountryCode && address.isoCountryCode !== 'KR') return false;
      const actual = new Set(tokens([address.region, address.subregion, address.city,
        address.district, address.name, address.formattedAddress].filter(Boolean).join(' ')));
      return required.every((token) => actual.has(token));
    });
  });
  return matches.length === 1 ? matches[0] : undefined;
}
