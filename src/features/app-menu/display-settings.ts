const THEME_KEY = "hwonhi:theme";
const SIDEBAR_KEY = "hwonhi:sidebar";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * 첫 화면을 그리기 전에 <head>에서 실행한다. 저장한 밝기와 접은 메뉴가 늦게 적용되어 깜빡이는 것을 막는다.
 * 값은 <html>의 data-theme, data-sidebar에 두고 화면은 CSS(globals.css의 dark, folded)로만 바꾼다.
 */
export const displayScript = `(function(){var d=document.documentElement.dataset,t,s;try{t=localStorage.getItem("${THEME_KEY}");s=localStorage.getItem("${SIDEBAR_KEY}")}catch(e){}d.theme=t||(matchMedia("${DARK_QUERY}").matches?"dark":"light");d.sidebar=s||"open"})()`;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 브라우저가 저장을 막아 두었으면 새로고침할 때까지만 바뀐다 */
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function apply() {
  const { dataset } = document.documentElement;
  // 버튼을 누른 적이 없으면 기기 설정을 따른다
  dataset.theme = read(THEME_KEY) ?? (matchMedia(DARK_QUERY).matches ? "dark" : "light");
  dataset.sidebar = read(SIDEBAR_KEY) ?? "open";
}

/** 기기 설정이나 다른 탭에서 바꾼 것을 따라간다 */
export function watchDisplay() {
  // 개발 서버의 Strict Mode는 다시 그릴 때 <html>에 스크립트가 넣은 값을 지운다
  apply();
  const device = matchMedia(DARK_QUERY);
  device.addEventListener("change", apply);
  window.addEventListener("storage", apply);
  return () => {
    device.removeEventListener("change", apply);
    window.removeEventListener("storage", apply);
  };
}

export function toggleTheme() {
  const { dataset } = document.documentElement;
  dataset.theme = dataset.theme === "dark" ? "light" : "dark";
  save(THEME_KEY, dataset.theme);
}

export function toggleSidebar() {
  const { dataset } = document.documentElement;
  dataset.sidebar = dataset.sidebar === "folded" ? "open" : "folded";
  save(SIDEBAR_KEY, dataset.sidebar);
}
