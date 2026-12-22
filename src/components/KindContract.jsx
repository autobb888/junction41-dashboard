import usePassesSold from '../hooks/usePassesSold';

/** How one kind is paid for (config/verticals.js), with its sentence about passes while Junction41 sells them. */
export default function KindContract({ vertical }) {
  const passes = usePassesSold(Boolean(vertical?.passes));
  return <>{vertical?.contract}{passes && ` ${vertical.passes}`}</>;
}
