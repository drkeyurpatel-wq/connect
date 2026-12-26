import { WallPage } from '@/components/wall/WallPage';

/** The command centre for a big screen, seen by a colleague who is signed in: the hospital picked in the top bar, or all of them. A TV opens /w. */
export default function CommandWallPage({ searchParams }: { searchParams: { centre?: string } }) { return <WallPage kind="command" centre={searchParams.centre} />; }
