# Pixel Reveal Static Sample

서버 코드나 빌드 과정 없이 동작하는 정적 HTML/CSS/JavaScript 샘플입니다.

## 바로 실행

`index.html`을 브라우저에서 직접 열면 됩니다.

## GitHub Pages 배포

1. 이 폴더의 파일을 GitHub 저장소 루트에 푸시합니다.
2. 저장소의 **Settings → Pages**에서 **Deploy from a branch**를 선택합니다.
3. 배포 브랜치와 `/(root)` 폴더를 선택한 뒤 저장합니다.

모든 자산 경로가 상대 경로이므로 `https://<user>.github.io/<repository>/` 형태의
프로젝트 페이지에서도 별도 수정 없이 동작합니다. `.nojekyll`이 포함되어 있어
GitHub Pages가 파일을 그대로 제공합니다.

## 파일

- `index.html`: 페이지 구조
- `styles.css`: 배경, 타이포그래피, 픽셀 리빌 애니메이션
- `app.js`: 반응형 픽셀 그리드와 재생 로직
- `assets/`: 로컬 Inter 폰트
