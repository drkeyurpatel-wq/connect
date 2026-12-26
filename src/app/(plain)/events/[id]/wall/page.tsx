import { WallPage } from '@/components/wall/WallPage';

/** The screen at the desk of an event: how many have arrived. Numbers only, no names. A TV opens /w. */
export default function EventWallPage({ params }: { params: { id: string } }) { return <WallPage kind="event" event={params.id} />; }
