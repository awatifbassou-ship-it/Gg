import CategoryPage from './pages/CategoryPage';
import PostPage from './pages/PostPage';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import BottomNav from '@/components/BottomNav';
import TopBar from '@/components/TopBar';
import Spinner from '@/components/Spinner';
import SignIn from '@/pages/SignIn';
import SignUp from '@/pages/SignUp';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import Home from '@/pages/Home';
import Reels from '@/pages/Reels';
import Create from '@/pages/Create';
import Activity from '@/pages/Activity';
import Messages from '@/pages/Messages';
import Conversation from '@/pages/Conversation';
import Search from '@/pages/Search';
import ProfilePage from '@/pages/ProfilePage';
import EditProfile from '@/pages/EditProfile';
import FollowersPage from '@/pages/FollowersPage';
import CountryPage from '@/pages/CountryPage';
import CityPage from '@/pages/CityPage';
import HashtagPage from '@/pages/HashtagPage';
import SavedPage from '@/pages/SavedPage';
import PassportPage from '@/pages/PassportPage';

function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner />
    </div>
  );
}

export default function App() {
  const { session, loading } = useAuth();
  const { t, dir } = useI18n();
  const location = useLocation();

  if (loading) return <FullPageSpinner />;

  const isAuthPage = ['/signin', '/signup', '/forgot-password', '/reset-password'].includes(
    location.pathname
  );

  if (!session && !isAuthPage) return <Navigate to="/signin" replace />;

  if (isAuthPage) {
    return (
      <Routes>
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
      </Routes>
    );
  }

  return (
    <div className="min-h-screen pb-16" dir={dir}>
      <TopBar />
      <main className="mx-auto max-w-2xl px-4 py-4 md:max-w-3xl">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/post/:postId" element={<PostPage />} />
          <Route path="/category/:categoryId" element={<CategoryPage />} />
          <Route path="/reels" element={<Reels />} />
          <Route path="/create" element={<Create />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/messages/:conversationId" element={<Conversation />} />
          <Route path="/search" element={<Search />} />
          <Route path="/u/:username" element={<ProfilePage />} />
          <Route path="/settings/profile" element={<EditProfile />} />
          <Route path="/u/:username/followers" element={<FollowersPage key="followers" tab="followers" />} />
          <Route path="/u/:username/following" element={<FollowersPage key="following" tab="following" />} />
          <Route path="/country/:code" element={<CountryPage />} />
          <Route path="/city/:id" element={<CityPage />} />
          <Route path="/hashtag/:tag" element={<HashtagPage />} />
          <Route path="/saved" element={<SavedPage />} />
          <Route path="/passport" element={<PassportPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  );
}
