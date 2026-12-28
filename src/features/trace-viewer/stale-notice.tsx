/** 다시 조회하지 못해 화면의 내용이 최신이 아닐 때 알린다 */
export function StaleNotice({ show }: { show: boolean }) {
  return (
    <div role="status">
      {show && (
        <p className="mb-4 rounded-lg bg-waiting px-3 py-2 text-sm text-waiting-foreground">
          새 내용을 불러오지 못해 마지막으로 불러온 내용을 보여주고 있어요. 연결되면 자동으로 바뀌어요.
        </p>
      )}
    </div>
  );
}
