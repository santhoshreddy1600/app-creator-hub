import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Favorites from "./pages/Favorites";
import AddProperty from "./pages/AddProperty";
import EditProperty from "./pages/EditProperty";
import Chats from "./pages/Chats";
import ChatDetail from "./pages/ChatDetail";
import Profile from "./pages/Profile";
import Architect from "./pages/Architect";
import Admin from "./pages/Admin";
import AgentAuth from "./pages/AgentAuth";
import AgentHome from "./pages/AgentHome";
import AgentChat from "./pages/AgentChat";
import AdminChats from "./pages/AdminChats";
import AdminAgentManager from "./pages/AdminAgentManager";
import PropertyDetail from "./pages/PropertyDetail";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/auth" element={<Index />} />
          <Route path="/favorites" element={<Favorites />} />
          <Route path="/add-property" element={<AddProperty />} />
          <Route path="/edit-property/:id" element={<EditProperty />} />
          <Route path="/chats" element={<Chats />} />
          <Route path="/chat/:id" element={<ChatDetail />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/architect" element={<Architect />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/agent-auth" element={<AgentAuth />} />
          <Route path="/agent-home" element={<AgentHome />} />
          <Route path="/agent-chat" element={<AgentChat />} />
          <Route path="/admin-chats" element={<AdminChats />} />
          <Route path="/admin-agent-manager" element={<AdminAgentManager />} />
          <Route path="/property/:id" element={<PropertyDetail />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
