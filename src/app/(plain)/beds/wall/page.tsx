import { WallPage } from '@/components/wall/WallPage';

/** The wall screen for a colleague who is signed in. A TV opens /w. */
export default function BedWallPage({ searchParams }: { searchParams: { centre?: string } }) { return <WallPage kind="beds" centre={searchParams.centre} />; }
