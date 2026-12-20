import { Routes, Route } from "react-router";
import NavBar from "./components/NavBar/NavBar";
import Feed from "./pages/Feed/Feed";
import Login from "./pages/Login/Login";
import Register from "./pages/Register/Register";
import VideoPage from "./pages/VideoPage/VideoPage";
import Upload from "./pages/Upload/Upload";

export default function App() {
  return (
    <>
      <NavBar />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/videos/:id" element={<VideoPage />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="*" element={<p className="page-message">Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}