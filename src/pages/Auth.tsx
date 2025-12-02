import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Home, KeyRound } from "lucide-react";

const Auth = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  
  // OTP state
  const [otpPhone, setOtpPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  
  // Reset password state
  const [resetPhone, setResetPhone] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [resetOtpSent, setResetOtpSent] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetResendCountdown, setResetResendCountdown] = useState(0);
  
  const formatPhoneNumber = (value: string) => {
    // Remove all non-digits
    const cleaned = value.replace(/\D/g, '');
    // Return formatted with +91 prefix
    return cleaned;
  };
  
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        navigate("/");
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        navigate("/");
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  // Countdown timer effect
  useEffect(() => {
    if (resendCountdown > 0) {
      const timer = setTimeout(() => {
        setResendCountdown(resendCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCountdown]);

  // Reset countdown timer effect
  useEffect(() => {
    if (resetResendCountdown > 0) {
      const timer = setTimeout(() => {
        setResetResendCountdown(resetResendCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [resetResendCountdown]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        toast({
          title: "Welcome back!",
          description: "You've successfully logged in.",
        });
      } else {
        if (!phone || !fullName) {
          throw new Error("Please fill in all fields");
        }

        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              phone,
              full_name: fullName,
            },
            emailRedirectTo: `${window.location.origin}/`,
          },
        });

        if (error) {
          if (error.message.includes("duplicate") || error.message.includes("unique constraint") || error.message.includes("profiles_phone_key")) {
            throw new Error("This phone number is already registered. Please use a different phone number.");
          }
          if (error.message.includes("Database error saving new user")) {
            throw new Error("This phone number or email is already registered. Please use different credentials.");
          }
          if (error.message.includes("already registered")) {
            throw new Error("This email is already registered. Please use a different email or try logging in.");
          }
          throw error;
        }

        toast({
          title: "Account created!",
          description: "Welcome to Archit Plan.",
        });
      }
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
      // Validate phone number format (Indian 10-digit number)
      if (!otpPhone || !/^\d{10}$/.test(otpPhone)) {
        throw new Error("Please enter a valid 10-digit mobile number");
      }

      // Format with +91 country code
      const fullPhone = `+91${otpPhone}`;

      const { data, error } = await supabase.functions.invoke('send-otp', {
        body: { phone: fullPhone }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setOtpSent(true);
      setResendCountdown(60);
      
      // Show which channels were successful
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
    setOtp(""); // Clear previous OTP input
    await handleSendOTP();
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpLoading(true);

    try {
      // Validate OTP format
      if (!otp || !/^\d{6}$/.test(otp)) {
        throw new Error("Please enter a valid 6-digit OTP");
      }

      // Format with +91 country code
      const fullPhone = `+91${otpPhone}`;

      const { data, error } = await supabase.functions.invoke('verify-otp', {
        body: { 
          phone: fullPhone,
          otp: otp 
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      // Set the session with the returned tokens
      if (data?.access_token && data?.refresh_token) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        });

        if (sessionError) throw sessionError;

        toast({
          title: "Success!",
          description: "You've been logged in successfully.",
        });

        // Wait a moment for session to propagate, then navigate
        setTimeout(() => {
          navigate("/");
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

  const handleSendResetOTP = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setResetLoading(true);

    try {
      if (!resetPhone || !/^\d{10}$/.test(resetPhone)) {
        throw new Error("Please enter a valid 10-digit mobile number");
      }

      const fullPhone = `+91${resetPhone}`;

      const { data, error } = await supabase.functions.invoke('send-otp', {
        body: { phone: fullPhone }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setResetOtpSent(true);
      setResetResendCountdown(60);
      
      toast({
        title: "OTP Sent!",
        description: "Check your phone for the password reset code.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    } finally {
      setResetLoading(false);
    }
  };

  const handleResendResetOTP = async () => {
    setResetOtp("");
    await handleSendResetOTP();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetLoading(true);

    try {
      if (!resetOtp || !/^\d{6}$/.test(resetOtp)) {
        throw new Error("Please enter a valid 6-digit OTP");
      }

      if (newPassword.length < 6) {
        throw new Error("Password must be at least 6 characters long");
      }

      if (newPassword !== confirmPassword) {
        throw new Error("Passwords do not match");
      }

      const fullPhone = `+91${resetPhone}`;

      // Verify OTP
      const { data: verifyData, error: verifyError } = await supabase.functions.invoke('verify-otp', {
        body: { 
          phone: fullPhone,
          otp: resetOtp 
        }
      });

      if (verifyError) throw verifyError;
      if (verifyData?.error) throw new Error(verifyData.error);

      // Update password using the session
      if (verifyData?.access_token && verifyData?.refresh_token) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: verifyData.access_token,
          refresh_token: verifyData.refresh_token,
        });

        if (sessionError) throw sessionError;

        // Update the password
        const { error: updateError } = await supabase.auth.updateUser({
          password: newPassword
        });

        if (updateError) throw updateError;

        toast({
          title: "Password Reset Successful!",
          description: "Your password has been updated. You can now log in.",
        });

        // Reset form and navigate to login
        setResetPhone("");
        setResetOtp("");
        setResetOtpSent(false);
        setNewPassword("");
        setConfirmPassword("");
        
        // Sign out to ensure they log in with new password
        await supabase.auth.signOut();
      } else {
        throw new Error("Failed to establish session");
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Password Reset Failed",
        description: error.message,
      });
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted p-4">
      <div className="absolute top-4 right-4">
        <Button 
          variant="outline" 
          onClick={() => navigate("/agent-auth")}
          className="gap-2"
        >
          Become an Agent
        </Button>
      </div>
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-center mb-4">
            <div className="p-3 bg-primary rounded-full">
              <Home className="h-8 w-8 text-primary-foreground" />
            </div>
          </div>
          <CardTitle className="text-2xl text-center">
            {isLogin ? "Welcome Back" : "Create Account"}
          </CardTitle>
          <CardDescription className="text-center">
            Sign in to access AI house plans and property listings
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="email" className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="email">Email/Phone</TabsTrigger>
              <TabsTrigger value="otp">Phone OTP</TabsTrigger>
              <TabsTrigger value="reset">Reset Password</TabsTrigger>
            </TabsList>
            
            <TabsContent value="email" className="space-y-4">
              <form onSubmit={handleAuth} className="space-y-4">
                {!isLogin && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="fullName">Full Name</Label>
                      <Input
                        id="fullName"
                        placeholder="Enter your full name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required={!isLogin}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="phone">Phone Number</Label>
                      <Input
                        id="phone"
                        type="tel"
                        placeholder="Enter your phone number"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required={!isLogin}
                      />
                    </div>
                  </>
                )}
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
                  {loading ? "Loading..." : isLogin ? "Sign In" : "Sign Up"}
                </Button>
              </form>
              <div className="mt-4 text-center text-sm">
                <button
                  type="button"
                  onClick={() => setIsLogin(!isLogin)}
                  className="text-primary hover:underline"
                >
                  {isLogin
                    ? "Don't have an account? Sign up"
                    : "Already have an account? Sign in"}
                </button>
              </div>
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
            
            <TabsContent value="reset" className="space-y-4">
              {!resetOtpSent ? (
                <form onSubmit={handleSendResetOTP} className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 mb-4">
                      <KeyRound className="h-5 w-5 text-primary" />
                      <Label className="text-base font-semibold">Reset Password</Label>
                    </div>
                    <Label htmlFor="resetPhone">Mobile Number</Label>
                    <div className="flex gap-2">
                      <div className="flex items-center px-3 border border-input rounded-md bg-muted">
                        <span className="text-sm font-medium">+91</span>
                      </div>
                      <Input
                        id="resetPhone"
                        type="tel"
                        placeholder="9876543210"
                        value={resetPhone}
                        onChange={(e) => {
                          const value = e.target.value.replace(/\D/g, '');
                          if (value.length <= 10) {
                            setResetPhone(value);
                          }
                        }}
                        maxLength={10}
                        required
                        className="flex-1"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Enter the mobile number you used to register
                    </p>
                  </div>
                  <Button type="submit" className="w-full" disabled={resetLoading}>
                    {resetLoading ? "Sending..." : "Send OTP"}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="resetOtp">Enter OTP</Label>
                    <Input
                      id="resetOtp"
                      type="text"
                      placeholder="Enter 6-digit code"
                      value={resetOtp}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, '');
                        if (value.length <= 6) {
                          setResetOtp(value);
                        }
                      }}
                      maxLength={6}
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      OTP sent to +91{resetPhone}
                    </p>
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="newPassword">New Password</Label>
                    <Input
                      id="newPassword"
                      type="password"
                      placeholder="Enter new password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="confirmPassword">Confirm Password</Label>
                    <Input
                      id="confirmPassword"
                      type="password"
                      placeholder="Confirm new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>
                  
                  <Button type="submit" className="w-full" disabled={resetLoading}>
                    {resetLoading ? "Resetting..." : "Reset Password"}
                  </Button>
                  
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={handleResendResetOTP}
                      disabled={resetLoading || resetResendCountdown > 0}
                    >
                      {resetResendCountdown > 0 
                        ? `Resend in ${resetResendCountdown}s` 
                        : "Resend OTP"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={() => {
                        setResetOtpSent(false);
                        setResetOtp("");
                        setNewPassword("");
                        setConfirmPassword("");
                        setResetResendCountdown(0);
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

export default Auth;
