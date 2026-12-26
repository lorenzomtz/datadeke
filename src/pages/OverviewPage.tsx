import FinishingLeadersCard from '../components/FinishingLeadersCard';
import GoaltendingCard from '../components/GoaltendingCard';
import OverviewSnapshot from '../components/OverviewSnapshot';
import RecentFormCard from '../components/RecentFormCard';
import ShotMapPreview from '../components/ShotMapPreview';
import TeamTrendChart from '../components/TeamTrendChart';

export default function OverviewPage() {
  return (
    <>
      <OverviewSnapshot />
      <TeamTrendChart />
      <FinishingLeadersCard />
      <ShotMapPreview />
      <GoaltendingCard />
      <RecentFormCard />
    </>
  );
}
