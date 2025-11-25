import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Briefcase, Phone } from "lucide-react";

const AgentAuth = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  
  // OTP state
  const [otpPhone, setOtpPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        // Check if user has admin role first
        const { data: adminRole } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", session.user.id)
          .eq("role", "admin")
          .maybeSingle();

        if (adminRole) {
          navigate("/admin-chats");
          return;
        }

        // Check if user already has agent role
        const { data: roles } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", session.user.id)
          .eq("role", "agent")
          .maybeSingle();

        if (roles) {
          navigate("/agent-chat");
        } else {
          // Add agent role using secure function
          const { error } = await supabase.rpc("add_agent_role");
          
          if (error) {
            console.error("Failed to assign agent role:", error);
            toast({
              variant: "destructive",
              title: "Error",
              description: "Failed to assign agent role.",
            });
          } else {
            navigate("/agent-chat");
          }
        }
      }
    };

    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        // Defer navigation to avoid deadlock
        setTimeout(() => {
          checkSession();
        }, 0);
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate, toast]);

  // Countdown timer effect
  useEffect(() => {
    if (resendCountdown > 0) {
      const timer = setTimeout(() => {
        setResendCountdown(resendCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCountdown]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { error, data } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;

      // Check if user is admin
      if (data?.user) {
        const { data: adminRole } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", data.user.id)
          .eq("role", "admin")
          .maybeSingle();

        if (adminRole) {
          toast({
            title: "Welcome Admin!",
            description: "Redirecting to admin chats...",
          });
          
          setTimeout(() => {
            navigate("/admin-chats");
          }, 500);
          return;
        }
      }

      // Add agent role after successful login (outside auth callback)
      setTimeout(async () => {
        await supabase.rpc("add_agent_role");
      }, 0);

      toast({
        title: "Welcome back!",
        description: "Redirecting to chat...",
      });
      
      // Navigate after successful login
      setTimeout(() => {
        navigate("/agent-chat");
      }, 500);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSendOTP = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setOtpLoading(true);

    try {
      if (!otpPhone || !/^\d{10}$/.test(otpPhone)) {
        throw new Error("Please enter a valid 10-digit mobile number");
      }

      const fullPhone = `+91${otpPhone}`;

      const { data, error } = await supabase.functions.invoke('send-otp', {
        body: { phone: fullPhone }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setOtpSent(true);
      setResendCountdown(60);
      
      let description = "Check your phone for the verification code.";
      if (data?.channels) {
        const sentVia = [];
        if (data.channels.sms) sentVia.push("SMS");
        if (data.channels.whatsapp) sentVia.push("WhatsApp");
        if (sentVia.length > 0) {
          description = `OTP sent via ${sentVia.join(" and ")}. Check your phone!`;
        }
      }
      
      toast({
        title: "OTP Sent!",
        description,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    } finally {
      setOtpLoading(false);
    }
  };

  const handleResendOTP = async () => {
    setOtp("");
    await handleSendOTP();
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpLoading(true);

    try {
      if (!otp || !/^\d{6}$/.test(otp)) {
        throw new Error("Please enter a valid 6-digit OTP");
      }

      const fullPhone = `+91${otpPhone}`;

      const { data, error } = await supabase.functions.invoke('verify-otp', {
        body: { 
          phone: fullPhone,
          otp: otp 
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.access_token && data?.refresh_token) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        });

        if (sessionError) throw sessionError;

        // Add agent role automatically
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { error: roleError } = await supabase.from("user_roles").insert({
            user_id: user.id,
            role: "agent",
          });
          
          // Ignore duplicate errors
          if (roleError && !roleError.message.includes("duplicate")) {
            console.error("Failed to assign agent role:", roleError);
          }
        }

        toast({
          title: "Success!",
          description: "Redirecting to agent dashboard...",
        });

        setTimeout(() => {
          navigate("/agent-dashboard");
        }, 500);
      } else {
        throw new Error("Failed to establish session");
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Verification Failed",
        description: error.message || "Invalid OTP. Please try again.",
      });
    } finally {
      setOtpLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted p-4">
      <div className="absolute top-4 right-4 flex items-center gap-2 text-sm text-muted-foreground bg-background/80 backdrop-blur-sm px-4 py-2 rounded-full border">
        <Phone className="h-4 w-4" />
        <span>Become an agent:</span>
        <a href="tel:9550160332" className="font-semibold text-foreground hover:underline">
          9550160332
        </a>
      </div>
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2">
          <Button 
            variant="ghost" 
            size="icon" 
            className="absolute left-4 top-4"
            onClick={() => navigate("/auth")}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center justify-center mb-4">
            <div className="p-3 bg-primary rounded-full">
              <Briefcase className="h-8 w-8 text-primary-foreground" />
            </div>
          </div>
          <CardTitle className="text-2xl text-center">
            Agent Login
          </CardTitle>
          <CardDescription className="text-center">
            Sign in to access your agent dashboard
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="email" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="email">Email/Phone</TabsTrigger>
              <TabsTrigger value="otp">Phone OTP</TabsTrigger>
            </TabsList>
            
            <TabsContent value="email" className="space-y-4">
              <form onSubmit={handleAuth} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="your@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Loading..." : "Sign In"}
                </Button>
              </form>
            </TabsContent>
            
            <TabsContent value="otp" className="space-y-4">
              {!otpSent ? (
                <form onSubmit={handleSendOTP} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="otpPhone">Mobile Number</Label>
                    <div className="flex gap-2">
                      <div className="flex items-center px-3 border border-input rounded-md bg-muted">
                        <span className="text-sm font-medium">+91</span>
                      </div>
                      <Input
                        id="otpPhone"
                        type="tel"
                        placeholder="9876543210"
                        value={otpPhone}
                        onChange={(e) => {
                          const value = e.target.value.replace(/\D/g, '');
                          if (value.length <= 10) {
                            setOtpPhone(value);
                          }
                        }}
                        maxLength={10}
                        required
                        className="flex-1"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Enter your 10-digit mobile number
                    </p>
                  </div>
                  <Button type="submit" className="w-full" disabled={otpLoading}>
                    {otpLoading ? "Sending..." : "Send OTP"}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOTP} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="otp">Enter OTP</Label>
                    <Input
                      id="otp"
                      type="text"
                      placeholder="Enter 6-digit code"
                      value={otp}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, '');
                        if (value.length <= 6) {
                          setOtp(value);
                        }
                      }}
                      maxLength={6}
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      OTP sent to +91{otpPhone}
                    </p>
                  </div>
                  <Button type="submit" className="w-full" disabled={otpLoading}>
                    {otpLoading ? "Verifying..." : "Verify OTP"}
                  </Button>
                  
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={handleResendOTP}
                      disabled={otpLoading || resendCountdown > 0}
                    >
                      {resendCountdown > 0 
                        ? `Resend in ${resendCountdown}s` 
                        : "Resend OTP"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={() => {
                        setOtpSent(false);
                        setOtp("");
                        setResendCountdown(0);
                      }}
                    >
                      Change Number
                    </Button>
                  </div>
                </form>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
};

export default AgentAuth;
