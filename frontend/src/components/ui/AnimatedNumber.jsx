// Shows a figure as it is. (It used to count up from zero; officials need the number, not an effect.)
// Kept as a component so existing callers keep working.
export default function AnimatedNumber({ value }) {
  return <>{value}</>;
}
