import { Routes, Route, useLocation } from "react-router";
import NavBar from "./components/NavBar/NavBar";
import Landing from "./pages/Landing/Landing";
import Watch from "./pages/Watch/Watch";
import Explore from "./pages/Explore/Explore";
import Login from "./pages/Login/Login";
import Register from "./pages/Register/Register";
import VideoPage from "./pages/VideoPage/VideoPage";
import Upload from "./pages/Upload/Upload";
import MyVideos from "./pages/MyVideos/MyVideos";

export default function App() {
  const { pathname } = useLocation();
  const fullScreen = pathname === "/watch";

  return (
    <>
      <NavBar />
      <main className={fullScreen ? "app-main app-main-full" : "app-main"}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/watch" element={<Watch />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/videos/:id" element={<VideoPage />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/me" element={<MyVideos />} />
          <Route path="*" element={<p className="page-message">Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}
