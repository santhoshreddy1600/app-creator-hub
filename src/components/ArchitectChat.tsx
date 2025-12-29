import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Sparkles, Loader2, Bot, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ParsedPlan {
  sqft?: number;
  bhk?: number;
  facing?: string;
  floors?: number;
  width?: number;
  length?: number;
  planType?: "2d" | "video";
}

interface ArchitectChatProps {
  onPlanGenerate: (plan: ParsedPlan) => void;
}

const ArchitectChat = ({ onPlanGenerate }: ArchitectChatProps) => {
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: "Hi! I'm your AI architect assistant. Tell me about your dream home and I'll help you generate a plan.\n\nFor example, you can say:\n• \"I want a 3 BHK house with 1200 sqft facing north\"\n• \"Design a 2-floor house with 4 bedrooms\"\n• \"Create a video tour of a 2 BHK apartment\""
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const extractPlanDetails = (text: string): ParsedPlan => {
    const plan: ParsedPlan = {};
    const lowerText = text.toLowerCase();

    // Extract BHK
    const bhkMatch = lowerText.match(/(\d+)\s*bhk/);
    if (bhkMatch) plan.bhk = parseInt(bhkMatch[1]);

    // Extract sqft
    const sqftMatch = lowerText.match(/(\d+)\s*(sqft|sq\s*ft|square\s*feet)/);
    if (sqftMatch) plan.sqft = parseInt(sqftMatch[1]);

    // Extract floors
    const floorsMatch = lowerText.match(/(\d+)\s*(floor|storey|story)/);
    if (floorsMatch) plan.floors = parseInt(floorsMatch[1]);
    if (lowerText.includes("g+1") || lowerText.includes("ground + 1")) plan.floors = 2;
    if (lowerText.includes("g+2") || lowerText.includes("ground + 2")) plan.floors = 3;

    // Extract facing
    const facings = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
    for (const facing of facings) {
      if (lowerText.includes(facing)) {
        plan.facing = facing;
        break;
      }
    }

    // Extract dimensions
    const dimMatch = lowerText.match(/(\d+)\s*[x×]\s*(\d+)/);
    if (dimMatch) {
      plan.width = parseInt(dimMatch[1]);
      plan.length = parseInt(dimMatch[2]);
      plan.sqft = plan.width * plan.length;
    }

    // Determine plan type
    if (lowerText.includes("video") || lowerText.includes("tour") || lowerText.includes("walkthrough")) {
      plan.planType = "video";
    } else {
      plan.planType = "2d";
    }

    return plan;
  };

  const generateAIResponse = (userMessage: string, parsedPlan: ParsedPlan): string => {
    const missing: string[] = [];
    if (!parsedPlan.sqft && !parsedPlan.width) missing.push("square footage or dimensions");
    if (!parsedPlan.bhk) missing.push("number of bedrooms (BHK)");
    if (!parsedPlan.facing) missing.push("facing direction");

    if (missing.length > 0) {
      return `I understood some details, but I still need: ${missing.join(", ")}.\n\nCould you please provide ${missing.length === 1 ? "this" : "these"}?`;
    }

    const planTypeText = parsedPlan.planType === "video" ? "home video tour" : "2D floor plan";
    const floorText = parsedPlan.floors ? ` with ${parsedPlan.floors} floor${parsedPlan.floors > 1 ? 's' : ''}` : "";
    
    return `Perfect! I've understood your requirements:\n\n• **${parsedPlan.bhk} BHK** house\n• **${parsedPlan.sqft} sq ft**${floorText}\n• **${parsedPlan.facing?.charAt(0).toUpperCase()}${parsedPlan.facing?.slice(1)}** facing\n• Type: **${planTypeText}**\n\nPrice: ₹${parsedPlan.planType === "video" ? "200" : "100"}\n\nClick the button below to proceed with payment and generation!`;
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMessage = input.trim();
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: userMessage }]);
    setLoading(true);

    try {
      // Parse the user's message for plan details
      const allMessages = [...messages, { role: "user" as const, content: userMessage }];
      
      // Combine all user messages to extract complete requirements
      const combinedUserText = allMessages
        .filter(m => m.role === "user")
        .map(m => m.content)
        .join(" ");
      
      const parsedPlan = extractPlanDetails(combinedUserText);
      const response = generateAIResponse(userMessage, parsedPlan);

      setMessages(prev => [...prev, { role: "assistant", content: response }]);

      // If we have all required fields, offer to generate
      if (parsedPlan.sqft && parsedPlan.bhk && parsedPlan.facing) {
        // Delay slightly to let user read the response
        setTimeout(() => {
          onPlanGenerate({
            ...parsedPlan,
            floors: parsedPlan.floors || 1
          });
        }, 500);
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to process your request. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          AI Architect Chat
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ScrollArea className="h-[300px] pr-4" ref={scrollRef}>
          <div className="space-y-4">
            {messages.map((message, idx) => (
              <div
                key={idx}
                className={`flex gap-2 ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {message.role === "assistant" && (
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <Bot className="h-4 w-4 text-primary" />
                  </div>
                )}
                <div
                  className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                    message.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted"
                  }`}
                >
                  <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ 
                    __html: message.content.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') 
                  }} />
                </div>
                {message.role === "user" && (
                  <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center shrink-0">
                    <User className="h-4 w-4 text-primary-foreground" />
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex gap-2">
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Bot className="h-4 w-4 text-primary" />
                </div>
                <div className="bg-muted rounded-lg px-3 py-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe your dream home..."
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
            disabled={loading}
          />
          <Button onClick={handleSend} disabled={loading || !input.trim()} size="icon">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default ArchitectChat;
