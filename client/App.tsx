import "./global.css";

import { Toaster } from "@/components/ui/toaster";
import { createRoot } from "react-dom/client";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Courses from "./pages/Courses";
import MyEnrollments from "./pages/MyEnrollments";
import CourseDetails from "./pages/CourseDetails";
import Enroll from "./pages/Enroll";
import OnlineTraining from "./pages/OnlineTraining";
import ClassroomTraining from "./pages/ClassroomTraining";
import CorporateTraining from "./pages/CorporateTraining";
import Placements from "./pages/Placements";
import Blog from "./pages/Blog";
import About from "./pages/About";
import Contact from "./pages/Contact";
import Auth from "./pages/Auth";
import PlaceholderPage from "./pages/PlaceholderPage";
import ScrollToTop from "./components/ScrollToTop"
import Overseas from "@/pages/Overseas";
import SetPassword from "./pages/SetPassword";
import ProtectedStudentRoute from "./components/ProtectedStudentRoute";
import StudentDashboard from "./pages/StudentDashboard";
import StudentCourse from "./pages/StudentCourse";
import StudentVideo from "./pages/StudentVideo";
import StudentProfile from "./pages/StudentProfile";
import VerifyCertificate from "./pages/VerifyCertificate";



const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    {/* Framer Motion drops transform animations when the OS asks for reduced motion */}
    <MotionConfig reducedMotion="user">

    <TooltipProvider>

      <Toaster />
      <Sonner />

      <BrowserRouter>
        <ScrollToTop />
        
<Routes>
  {/* Public marketing pages: no login required */}
  <Route path="/" element={<Index />} />
  <Route path="/courses" element={<Courses />} />
  <Route path="/courses/:id" element={<CourseDetails />} />
  <Route path="/enroll/:id" element={<Enroll />} />
  <Route path="/my-enrollments" element={<MyEnrollments />} />
  <Route path="/online-training" element={<OnlineTraining />} />
  <Route path="/classroom-training" element={<ClassroomTraining />} />
  <Route path="/corporate-training" element={<CorporateTraining />} />
  <Route path="/overseas" element={<Overseas />} />
  <Route path="/placements" element={<Placements />} />
  <Route path="/blog" element={<Blog />} />
  <Route path="/about" element={<About />} />
  <Route path="/contact" element={<Contact />} />

  {/* Account pages */}
  <Route path="/login" element={<Auth />} />
  <Route path="/register" element={<Auth />} />
  <Route path="/set-password" element={<SetPassword />} />
  <Route path="/verify-certificate" element={<VerifyCertificate />} />
  <Route path="/verify-certificate/:certificateId" element={<VerifyCertificate />} />
  <Route path="/portal" element={<Navigate to="/student-dashboard" replace />} />

  {/* Student LMS: requires a valid student session (the API enforces access too) */}
  <Route
    path="/student-dashboard"
    element={
      <ProtectedStudentRoute>
        <StudentDashboard />
      </ProtectedStudentRoute>
    }
  />
  <Route
    path="/student-dashboard/profile"
    element={
      <ProtectedStudentRoute>
        <StudentProfile />
      </ProtectedStudentRoute>
    }
  />
  <Route
    path="/student-dashboard/courses/:courseId"
    element={
      <ProtectedStudentRoute>
        <StudentCourse />
      </ProtectedStudentRoute>
    }
  />
  <Route
    path="/student-dashboard/courses/:courseId/videos/:videoId"
    element={
      <ProtectedStudentRoute>
        <StudentVideo />
      </ProtectedStudentRoute>
    }
  />

  <Route
    path="/admin"
    element={
      <PlaceholderPage
        title="Admin Dashboard"
        description="Manage courses, students, and enquiries."
      />
    }
  />

  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
  <Route path="*" element={<NotFound />} />
</Routes>

      </BrowserRouter>
    </TooltipProvider>
    </MotionConfig>
  </QueryClientProvider>
);

createRoot(document.getElementById("root")!).render(<App />);
