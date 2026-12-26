import { reportCard } from '../../utils/wanted';
import { ReportWindow } from '../Report';

/** Tells Junction41 that a card is wrong, or one answer on it (`answer`: { seller, datasetId, title }). */
export default function ReportWanted({ cardId, answer, onClose }) {
  return (
    <ReportWindow
      title={answer ? 'Report this answer' : 'Report this card'} name={answer?.title} onClose={onClose}
      send={(reason) => reportCard(cardId, { reason, ...(answer && { seller: answer.seller, datasetId: answer.datasetId }) })}
    />
  );
}
