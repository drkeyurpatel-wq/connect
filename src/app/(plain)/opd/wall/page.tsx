import { WallPage } from '@/components/wall/WallPage';

/** The wall screen for a colleague who is signed in. A TV opens /w. */
export default function OpdWallPage({ searchParams }: { searchParams: { centre?: string } }) { return <WallPage kind="opd" centre={searchParams.centre} />; }
